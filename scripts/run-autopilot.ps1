# run-autopilot.ps1
# This script triggers the Gemini agent to pick up a task and work on it.

$repo = "Sirrine-Jonathan/robits-neon-tactical"
$projectTitle = "Robits Tactical Development"

Write-Host "Launching Gemini Autopilot for Project: $projectTitle..."

gemini --approval-mode=yolo -p "Connect to the GitHub MCP. Find the GitHub Project '$projectTitle' for repo '$repo'. Look for the highest priority open issue that isn't assigned. Assign it to yourself, then implement the fix or feature in the current workspace, run tests, and open a PR. If multiple tasks exist, pick the one that seems most impactful for the next release."
