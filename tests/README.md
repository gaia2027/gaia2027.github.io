# Account and submission browser regression

## Password reset

Run `node tests/password-reset-flow.mjs` with the local app on port 5173 (or set `TEST_BASE_URL`). Set `PLAYWRIGHT_MODULE_PATH` to Playwright's `index.mjs` if needed; this test uses installed Microsoft Edge. All Supabase requests are mocked, including reset emails and password updates. It checks valid/invalid recovery links, expired links with existing sessions, password validation, backend errors, signup/login regression and mobile layout. Screenshots in `output/` are local-only artifacts.

## Account and submission

The test intercepts all Supabase requests in an isolated browser. It never registers real users, sends emails or writes to the live database.

Start the application on port 5180 with npm run dev -- --host 127.0.0.1 --port 5180 --strictPort, then run node tests/account-submission-flow.mjs.

Requires Playwright and local Chrome. Set PLAYWRIGHT_MODULE_PATH to an existing Playwright index.mjs if it is not installed in this checkout. The local app must have Supabase configured so the forms render; all backend traffic is mocked by the test.

Checks registration name metadata, personalized welcome, profile prefilling, inline editing, draft reload, file upload on SAVE, preservation on text-only updates, missing-file warning and login redirect to Account, required fields on SUBMIT, uploaded-file download, error handling, visible mobile forms and JavaScript errors. Screenshot outputs named *.local.png are local review artifacts and should not be committed.
