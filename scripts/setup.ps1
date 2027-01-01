$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $RootDir

$LibDir = Join-Path $RootDir "java-bridge\lib"
$BuildDir = Join-Path $RootDir "java-bridge\build"
$SrcDir = Join-Path $RootDir "java-bridge\src"
$FreeJ2meJar = Join-Path $LibDir "freej2me.jar"
$ZipPath = Join-Path $LibDir "freej2me_plus-v1.53.zip"
$DownloadUrl = "https://github.com/TASEmulators/freej2me-plus/releases/download/1.53/freej2me_plus-v1.53.zip"

New-Item -ItemType Directory -Force -Path $LibDir, $BuildDir, (Join-Path $RootDir "data\jars"), (Join-Path $RootDir "data\sessions") | Out-Null

if (-not (Test-Path $FreeJ2meJar)) {
    Write-Host "[setup] Downloading FreeJ2ME-Plus v1.53..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $DownloadUrl -OutFile $ZipPath -UseBasicParsing

    Write-Host "[setup] Inspecting archive entries..."
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    $jarEntries = $zip.Entries | Where-Object {
        $_.Name -like "*freej2me*.jar" -and $_.Name -notlike "*-lr.jar" -and $_.Name -notlike "*-sdl.jar"
    }
    if (-not $jarEntries) {
        $jarEntries = $zip.Entries | Where-Object { $_.Name -like "*.jar" -and $_.Name -notlike "*-lr.jar" -and $_.Name -notlike "*-sdl.jar" }
    }
    $chosen = $jarEntries | Select-Object -First 1
    if (-not $chosen) {
        $zip.Dispose()
        throw "No suitable freej2me jar found inside $ZipPath"
    }
    Write-Host "[setup] Extracting $($chosen.FullName) -> $FreeJ2meJar"
    [System.IO.Compression.ZipFileExtensions]::ExtractToFile($chosen, $FreeJ2meJar, $true)
    $zip.Dispose()
    Remove-Item -Force $ZipPath -ErrorAction SilentlyContinue
} else {
    Write-Host "[setup] Using existing $FreeJ2meJar"
}

Write-Host "[setup] Compiling java-bridge sources..."
$javaFiles = Get-ChildItem -Path $SrcDir -Recurse -Filter "*.java" | ForEach-Object { $_.FullName }
if (-not $javaFiles -or $javaFiles.Count -eq 0) {
    throw "No .java files found in $SrcDir"
}

if (Test-Path $BuildDir) {
    Remove-Item -Recurse -Force $BuildDir
}
New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null

& javac --release 11 -encoding UTF-8 -cp $FreeJ2meJar -d $BuildDir @javaFiles
if ($LASTEXITCODE -ne 0) {
    throw "javac compilation failed with exit code $LASTEXITCODE"
}
Write-Host "[setup] Compiled $($javaFiles.Count) Java files into $BuildDir"

Write-Host "[setup] Installing Node.js dependencies..."
& npm install
if ($LASTEXITCODE -ne 0) {
    throw "npm install failed with exit code $LASTEXITCODE"
}

Write-Host "[setup] Done! Run 'npm start' to launch J2ME Cloud Runner."
