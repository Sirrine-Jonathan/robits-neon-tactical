# run-autopilot.ps1
# This script triggers the Gemini agent to pick up a task and work on it.

$repo = "Sirrine-Jonathan/robits-neon-tactical"
$projectTitle = "Robits Tactical Development"

Write-Host "Launching Gemini Autopilot for Project: $projectTitle..."

$prompt = @"
Connect to the GitHub MCP. 
1. Access the GitHub Project '$projectTitle' for repo '$repo'.
2. Look for items in the 'Ready' column.
3. IF items exist in 'Ready':
   - Pick the highest priority unassigned task.
   - Assign it to yourself.
   - Move it to 'In Progress'.
   - Implement the feature or fix in the current workspace.
   - Run existing tests and add new ones if applicable.
   - Open a self-contained Pull Request.
4. IF 'Ready' is empty:
   - Analyze the current codebase, recent PRs, and the existing backlog.
   - Propose 2-3 new technical debt improvements, feature enhancements, or tests.
   - Add these as new 'Draft' items to the 'Backlog' column for human review.
   - If the backlog is already healthy, you may choose to do nothing.
"@

gemini --approval-mode=yolo -p $prompt
