# PowerShell script to start the FastAPI server
Set-Location $PSScriptRoot
& .\venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload --port 8000

