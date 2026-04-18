# TODO

> [!IMPORTANT]
> This local TODO has been migrated to the [Robits Tactical Development](https://github.com/users/Sirrine-Jonathan/projects/8) GitHub Project. 
> Please add new tasks directly to the GitHub Project or create Issues in the repository.

## Automation Setup
To run the autonomous autopilot:
1. Run `./scripts/setup-automation.ps1` to configure your environment.
2. Ensure `GITHUB_PERSONAL_ACCESS_TOKEN` is set.
3. Run `./scripts/run-autopilot.ps1` manually or set up a Windows Task Scheduler job to run it periodically.

### Creating a Scheduled Task (Cron)
Run this in an Administrator PowerShell to check for tasks every day at 2 AM:
```powershell
$action = New-ScheduledTaskAction -Execute 'PowerShell.exe' -Argument "-File C:\Path\To\Robits\scripts\run-autopilot.ps1"
$trigger = New-ScheduledTaskTrigger -Daily -At 2am
Register-ScheduledTask -Action $action -Trigger $trigger -TaskName "RobitsAutopilot" -Description "Gemini AI Autopilot for Robits Development"
```
