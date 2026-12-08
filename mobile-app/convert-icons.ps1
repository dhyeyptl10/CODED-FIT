Add-Type -AssemblyName System.Drawing

$assets = "c:\Users\DHYEY PATEL\Downloads\CF-CODED FIT\mobile-app\assets"

# Convert icon.png (actually JPG) to real PNG
$iconPath = Join-Path $assets "icon.png"
$tmpPath = Join-Path $assets "icon_tmp.png"
$img = [System.Drawing.Image]::FromFile($iconPath)
$img.Save($tmpPath, [System.Drawing.Imaging.ImageFormat]::Png)
$img.Dispose()
Remove-Item $iconPath
Rename-Item $tmpPath "icon.png"
Write-Host "icon.png converted to real PNG"

# Convert adaptive-icon.png (actually JPG) to real PNG
$aiPath = Join-Path $assets "adaptive-icon.png"
$aiTmpPath = Join-Path $assets "adaptive_tmp.png"
$img2 = [System.Drawing.Image]::FromFile($aiPath)
$img2.Save($aiTmpPath, [System.Drawing.Imaging.ImageFormat]::Png)
$img2.Dispose()
Remove-Item $aiPath
Rename-Item $aiTmpPath "adaptive-icon.png"
Write-Host "adaptive-icon.png converted to real PNG"

Write-Host "All icons converted successfully!"
