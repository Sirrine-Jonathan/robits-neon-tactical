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
The autopilot is currently configured to run every 30 minutes. To check the status or update the task, run the following in Administrator PowerShell:

**Check Status:**
```powershell
Get-ScheduledTask -TaskName "RobitsAutopilot"
```

**Run Manually Now:**
```powershell
Start-ScheduledTask -TaskName "RobitsAutopilot"
```

**Unregister Task:**
```powershell
Unregister-ScheduledTask -TaskName "RobitsAutopilot" -Confirm:$false
```
