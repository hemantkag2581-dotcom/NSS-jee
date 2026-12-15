# NSS JEE Cell website

## Start the website on Windows

1. Open PowerShell or the VS Code terminal.
2. Go to the project folder:

   ```powershell
   cd "C:\Users\heman\OneDrive\pythonnnn\Documents\GitHub\NSS jee"
   ```

3. Start the development server:

   ```powershell
   npm.cmd run dev
   ```

4. Open the **Local** URL Vite prints in the terminal. It is usually <http://localhost:5173/>.

Keep that terminal window open while using the site. To stop the server, focus the terminal and press **Ctrl+C**. After shutting down or restarting the PC, repeat steps 1–4; the project files and downloaded JEE paper are saved in this repository.

Use `npm.cmd` in PowerShell. Running `npm` may invoke `npm.ps1` and fail if PowerShell script execution is restricted.

If the project dependencies are missing, install them once from the project folder:

```powershell
npm.cmd install
```

## Production build

```powershell
npm.cmd run build
```

## JEE Main 2026 paper

The 5 April 2026 Shift 1 paper is included in the site. Its questions and available diagrams are stored in `src/jee-main-2026-apr-5-shift-1.json` and `public/questions/jee-main-2026/`. Chemistry question 64 has missing structure diagrams in the supplied source PDF; it is marked incomplete and disabled in the test.
