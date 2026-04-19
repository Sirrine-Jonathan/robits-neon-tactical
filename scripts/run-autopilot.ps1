# scripts/run-autopilot.ps1
# This script manages the multi-role autonomous workflow for Robits development.

# 1. Set Working Directory to project root
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $ScriptDir\..

$repo = "Sirrine-Jonathan/robits-neon-tactical"
$projectTitle = "Robits Tactical Development"

# 2. Load State and Determine Role
$statePath = "$ScriptDir\autopilot-state.json"
if (!(Test-Path $statePath)) {
    $state = @{ currentIndex = 0; roles = @("developer", "reviewer", "responder", "orchestrator", "tester", "planner") }
    $state | ConvertTo-Json | Set-Content $statePath
} else {
    $state = Get-Content $statePath | ConvertFrom-Json
}

$role = $state.roles[$state.currentIndex]
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$logFile = "logs\$role-$timestamp.log"

if (!(Test-Path "logs")) { New-Item -ItemType Directory -Path "logs" }

Write-Host "--- ROBITS AUTOPILOT ---"
Write-Host "Role: $role"
Write-Host "Log: $logFile"

# 3. Define Role Prompts
$prompts = @{
    "developer" = @"
Connect to the GitHub MCP. Access Project '$projectTitle' for repo '$repo'.
TASK: Pick exactly ONE item from the 'Ready' column.
ENFORCEMENT: Each Task must have exactly ONE unique feature branch and exactly ONE Pull Request.
ACTION:
1. Assign the issue to yourself and move it to 'In Progress'.
2. Create a NEW isolated feature branch based off the current 'dev' branch. 
   - Branch naming convention: 'feat/task-description-issue#XX'
3. Implement ONLY the changes required for this specific task.
4. Run tests to ensure stability.
5. Open a Pull Request targeting the 'dev' branch.
6. CRITICAL: The PR body MUST contain 'Linked Issue: #IssueNumber' and a clear summary of changes.
"@

    "reviewer" = @"
Connect to the GitHub MCP.
TASK: Pick exactly ONE open PR targeting the 'dev' branch that does not have a review comment from you.
ACTION:
1. Identify the 'Linked Issue: #IssueNumber' from the PR body.
2. Read the original task requirements from that Issue.
3. Review the code changes for logic, security, and style.
4. Leave a detailed technical review comment on the PR. 
5. DO NOT approve or merge.
"@

    "responder" = @"
Connect to the GitHub MCP.
TASK: Pick exactly ONE open PR targeting the 'dev' branch that has review comments.
ACTION:
1. Read the review feedback and the linked Issue.
2. Checkout the PR's branch.
3. Apply fixes or address the reviewer's concerns.
4. Commit and push to the same branch.
5. Add a comment: 'Addressed review concerns.'
"@

    "orchestrator" = @"
Connect to the GitHub MCP.
TASK: Manage all PRs targeting the 'dev' branch.
ACTION:
1. For each PR:
   - Check if it has a review comment and if concerns have been addressed.
   - If the PR is stable and approved (or ready), merge it into the 'dev' branch.
2. Resolve any minor merge conflicts in the 'dev' branch if they arise.
"@

    "tester" = @"
Connect to the GitHub MCP.
TASK: Verify the stability of the 'dev' branch.
ACTION:
1. Checkout 'dev'.
2. Run all integration and Playwright tests.
3. Perform manual-style verification of new features using the Netlify dev deployment.
4. If 'dev' is stable and all 'Ready' tasks are accounted for, open a Pull Request from 'dev' into 'main' for human release approval.
"@

    "planner" = @"
Connect to the GitHub MCP. Access Project '$projectTitle' for repo '$repo'.
TASK: Pick exactly ONE item from the 'Backlog' column that does NOT have the 'planned' label.
ACTION:
1. Analyze the codebase and the task requirements.
2. Write a detailed 'Implementation Strategy' as a comment on the Issue.
3. Apply the 'planned' label to the Issue.
4. DO NOT move it to 'Ready' (leave that for humans).
"@
}

$currentPrompt = $prompts[$role]

# 4. Execute with Logging
try {
    gemini --approval-mode=yolo -p $currentPrompt | Tee-Object -FilePath $logFile
} finally {
    # 5. Rotate Role for next run
    $state.currentIndex = ($state.currentIndex + 1) % $state.roles.Count
    $state | ConvertTo-Json | Set-Content $statePath
    Pop-Location
}
