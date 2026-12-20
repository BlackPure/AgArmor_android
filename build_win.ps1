param(
    [switch]$Dev,
    [switch]$RegionBypass,
    [string]$OutApk = ""
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildDir    = Join-Path $ProjectRoot "build"
$DistDir     = Join-Path $ProjectRoot "dist"
$AppDir      = Join-Path $ProjectRoot "app"
$ToolsDir    = Join-Path $ProjectRoot "tools"
$BuilderDir  = Join-Path $ProjectRoot "modules\builder"

$JdkBin      = Join-Path $ProjectRoot ".toolchain\jdk\bin"
$BtDir       = Join-Path $ProjectRoot ".toolchain\build-tools"
$JavaExe     = Join-Path $JdkBin "java.exe"
$JavacExe    = Join-Path $JdkBin "javac.exe"
$AaptExe     = Join-Path $BtDir "aapt.exe"
$ApksignerJar = Join-Path $BtDir "lib\apksigner.jar"
$AndroidJar  = Join-Path $ToolsDir "android.jar"
$R8Jar       = Join-Path $ToolsDir "r8.jar"
$Keystore    = Join-Path $ToolsDir "debug.keystore"

foreach ($req in @($JavaExe, $JavacExe, $AaptExe, $ApksignerJar, $AndroidJar, $R8Jar, $Keystore)) {
    if (-not (Test-Path $req)) {
        throw "Missing required build tool/file: $req"
    }
}

$env:DEV_MODE = if ($Dev) { "1" } else { "0" }
$env:NO_BYPASS = if ($RegionBypass) { "0" } else { "1" }

if ([string]::IsNullOrWhiteSpace($OutApk)) {
    if ($Dev) {
        $OutApk = Join-Path $DistDir ($(if ($RegionBypass) { "AgArmor-dev-region-bypass.apk" } else { "AgArmor-dev.apk" }))
    } else {
        $OutApk = Join-Path $DistDir ($(if ($RegionBypass) { "AgArmor-2.42.0-region-bypass.apk" } else { "AgArmor-2.42.0.apk" }))
    }
}

Write-Host "============================================================"
Write-Host "  AgArmor / Aero Android APK Build (Core 2.42.0 ARM64)"
Write-Host "  Output: $OutApk"
Write-Host "  DevMode=$($env:DEV_MODE)  NoBypass=$($env:NO_BYPASS)"
Write-Host "============================================================"

# Clean build subdirs
foreach ($d in @("gen", "res", "obj", "dex", "staging")) {
    $p = Join-Path $BuildDir $d
    if (Test-Path $p) { Remove-Item -Recurse -Force $p }
    New-Item -ItemType Directory -Force -Path $p | Out-Null
}
foreach ($f in @("unaligned.apk", "aligned.apk")) {
    $p = Join-Path $BuildDir $f
    if (Test-Path $p) { Remove-Item -Force $p }
}
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null

function Assert-Exit([string]$Stage) {
    if ($LASTEXITCODE -ne 0) {
        throw "Stage failed ($Stage) with exit code $LASTEXITCODE"
    }
}

# [1/8] Config Generation
Write-Host "`n>>> [1/8] Generating BuildConfig.java, gen.xml, AndroidManifest.xml..."
& python (Join-Path $BuilderDir "01_gen_config.py") $BuildDir
Assert-Exit "01_gen_config"

$TargetManifest = Join-Path $BuildDir "AndroidManifest.xml"
$AppResDir      = Join-Path $AppDir "src\main\res"
$BuildResDir    = Join-Path $BuildDir "res"
$GenDir         = Join-Path $BuildDir "gen"
$ObjDir         = Join-Path $BuildDir "obj"
$DexDir         = Join-Path $BuildDir "dex"
$StagingDir     = Join-Path $BuildDir "staging"

# [2/8] Generate R.java
Write-Host "`n>>> [2/8] Generating R.java via aapt..."
& $AaptExe package -f -m -J $GenDir -M $TargetManifest -S $BuildResDir -S $AppResDir --auto-add-overlay -I $AndroidJar
Assert-Exit "02_r_java"
if ($Dev) {
    & $AaptExe package -f -m -J $GenDir -M $TargetManifest -S $BuildResDir -S $AppResDir --auto-add-overlay -I $AndroidJar --custom-package com.agy
    Assert-Exit "02_r_java_dev_compat"
}

# [3/8] Compile Java Sources
Write-Host "`n>>> [3/8] Compiling Java sources (JDK 17 -> -source 1.8 -target 1.8)..."
$JavaList = Join-Path $BuildDir "java_sources.txt"
$JavaFiles = @()
$JavaFiles += Get-ChildItem (Join-Path $AppDir "src\main\java") -Recurse -Filter "*.java" | ForEach-Object { '"' + ($_.FullName -replace '\\', '/') + '"' }
$JavaFiles += Get-ChildItem $GenDir -Recurse -Filter "*.java" | ForEach-Object { '"' + ($_.FullName -replace '\\', '/') + '"' }
[System.IO.File]::WriteAllLines($JavaList, $JavaFiles, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "  Compiling $($JavaFiles.Count) Java source file(s)..."
& $JavacExe -encoding UTF-8 "-J-Dfile.encoding=UTF-8" -source 1.8 -target 1.8 -d $ObjDir -cp $AndroidJar "@$JavaList"
Assert-Exit "03_compile_java"

# [4/8] D8 Dexing
Write-Host "`n>>> [4/8] Converting bytecode to classes.dex (D8, min-api 24)..."
$ClassList = Join-Path $BuildDir "class_files.txt"
$ClassFiles = Get-ChildItem $ObjDir -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
[System.IO.File]::WriteAllLines($ClassList, $ClassFiles, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "  Dexing $($ClassFiles.Count) class file(s)..."
& $JavaExe -cp $R8Jar com.android.tools.r8.D8 --output $DexDir --lib $AndroidJar --min-api 24 "@$ClassList"
Assert-Exit "04_dex"
$DexFile = Join-Path $DexDir "classes.dex"
if (-not (Test-Path $DexFile)) { throw "D8 did not produce $DexFile" }
Write-Host "  [OK] classes.dex: $((Get-Item $DexFile).Length) bytes"

# [5/8] Stage Assets (2.42.0 ARM64 + L5 AgArmor binary + Web 2.42.0 + Env + Armor)
Write-Host "`n>>> [5/8] Staging runtime, web, env, and armor assets..."
$StageFlag = if ($RegionBypass) { "--region-bypass" } else { "--no-bypass" }
& python (Join-Path $BuilderDir "05_stage_assets.py") $StagingDir $StageFlag
Assert-Exit "05_stage_assets"

# [6/8] Package Unaligned APK
Write-Host "`n>>> [6/8] Packaging unaligned APK..."
$UnalignedApk = Join-Path $BuildDir "unaligned.apk"
& $AaptExe package -f -M $TargetManifest -S $BuildResDir -S $AppResDir --auto-add-overlay -I $AndroidJar -F $UnalignedApk
Assert-Exit "06_aapt_package"
& python (Join-Path $BuilderDir "pack_apk_win.py") $UnalignedApk $DexFile (Join-Path $StagingDir "assets")
Assert-Exit "06_pack_apk_win"

# [7/8] ZipAlign
Write-Host "`n>>> [7/8] ZipAligning APK (4-byte alignment)..."
$AlignedApk = Join-Path $BuildDir "aligned.apk"
& python (Join-Path $BuilderDir "align.py") $UnalignedApk $AlignedApk 4
Assert-Exit "07_zipalign"

# [8/8] Sign & Verify APK
Write-Host "`n>>> [8/8] Signing & verifying APK via apksigner..."
& $JavaExe -jar $ApksignerJar sign --ks $Keystore --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out $OutApk $AlignedApk
Assert-Exit "08_apksign"
& $JavaExe -jar $ApksignerJar verify --verbose $OutApk
Assert-Exit "09_apkverify"

$Info = Get-Item $OutApk
$Sha = (Get-FileHash -Algorithm SHA256 $OutApk).Hash.ToLower()
Write-Host "`n============================================================"
Write-Host "  BUILD SUCCESSFUL!"
Write-Host "  APK   : $($Info.FullName)"
Write-Host "  Size  : $([Math]::Round($Info.Length / 1MB, 2)) MB ($($Info.Length) bytes)"
Write-Host "  SHA256: $Sha"
Write-Host "============================================================"
