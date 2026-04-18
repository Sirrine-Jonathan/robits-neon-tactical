# setup-automation.ps1
# This script prepares the environment for autonomous task completion.

$geminiConfigDir = "$HOME\.gemini"
$settingsPath = "$geminiConfigDir\settings.json"
$policyDir = "$geminiConfigDir\policies"
$automationPolicyPath = "$policyDir\automation.toml"

# 1. Ensure directories exist
if (!(Test-Path $policyDir)) {
    New-Item -ItemType Directory -Path $policyDir -Force
}

# 2. Add GitHub MCP server to settings.json if not present
# Note: This assumes Docker is installed and a GITHUB_TOKEN is in environment.
Write-Host "Updating Gemini settings for GitHub MCP..."
if (Test-Path $settingsPath) {
    $settings = Get-Content $settingsPath | ConvertFrom-Json
    if (!$settings.mcpServers.github) {
        $settings | Add-Member -MemberType NoteProperty -Name "mcpServers" -Value @{
            github = @{
                command = "docker"
                args = @("run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "ghcr.io/github/github-mcp-server:latest")
            }
        }
        $settings | ConvertTo-Json -Depth 10 | Set-Content $settingsPath
    }
} else {
    $defaultSettings = @{
        mcpServers = @{
            github = @{
                command = "docker"
                args = @("run", "-i", "--rm", "-e", "GITHUB_PERSONAL_ACCESS_TOKEN", "ghcr.io/github/github-mcp-server:latest")
            }
        }
    }
    $defaultSettings | ConvertTo-Json -Depth 10 | Set-Content $settingsPath
}

# 3. Create Automation Policy
Write-Host "Creating autonomous policy..."
$policyContent = @"
[[rule]]
toolName = "*"
mcpName = "github"
decision = "allow"
priority = 100

[[rule]]
toolName = ["write_file", "run_shell_command", "replace"]
decision = "allow"
priority = 100
interactive = false
"@
Set-Content -Path $automationPolicyPath -Value $policyContent

Write-Host "Automation setup complete."
Write-Host "Ensure GITHUB_PERSONAL_ACCESS_TOKEN is set in your environment."
