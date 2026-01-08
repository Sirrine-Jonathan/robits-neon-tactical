# This is the "Ultra Nuclear" version of the reset script.
# It captures your remote URL, wipes the local git metadata, and starts fresh.

Write-Host "WARNING: This will completely wipe your local git metadata and history." -ForegroundColor Red
$confirmation = Read-Host "Are you sure you want to proceed? (y/n)"

if ($confirmation -ne 'y') {
    Write-Host "Operation cancelled."
    exit
}

# 1. Capture the current remote URL so we don't lose the link to GitHub/Netlify
Write-Host "Capturing remote URL..."
$remoteUrl = git remote get-url origin
if (-not $remoteUrl) {
    Write-Host "Could not find remote URL. Please make sure you have a remote named 'origin'." -ForegroundColor Red
    exit
}
Write-Host "Remote found: $remoteUrl"

# 2. Remove the existing .git directory (the source of the corruption)
Write-Host "Removing corrupted .git directory..."
Remove-Item -Path .git -Recurse -Force -ErrorAction SilentlyContinue

# 3. Initialize a brand new git repository
Write-Host "Initializing fresh repository..."
git init

# 4. Re-add the remote origin
Write-Host "Restoring remote connection..."
git remote add origin $remoteUrl

# 5. Stage all files (respecting .gitignore, so .env is excluded)
Write-Host "Staging files..."
git add -A

# 6. Create the fresh initial commit
Write-Host "Creating fresh commit..."
git commit -m "initial commit: fresh start for Robits on robits.fun"

# 7. Ensure branch is named main
Write-Host "Setting branch to main..."
git branch -M main

Write-Host "`nSUCCESS: History has been reset locally!" -ForegroundColor Green
Write-Host "Your .env file was NOT committed."
Write-Host "To update GitHub and Netlify, run this final command:" -ForegroundColor Yellow
Write-Host "git push -f origin main"
