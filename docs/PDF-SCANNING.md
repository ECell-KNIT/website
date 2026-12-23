# Resource PDFs on Vercel

Only upload council material intended for public release. Scanning sends the file over HTTPS to an ephemeral GitHub Actions runner. External resource links, private student data and dynamically generated certificates are outside this scanner. Do not add a public ClamAV port.

The default Vercel setup accepts a resource link while file scanning is offline. Enable file uploads by configuring the same dedicated 64-character lowercase hex PDF_SCAN_SECRET in Vercel Production and GitHub Actions Secrets. Never use the app signing key or mail secret. Redeploy, set the repository variable PDF_SCAN_ENABLED to 1 and run Scan resource PDFs on main. The workflow is bound to https://ecell-knit.vercel.app. Update the workflow before changing the hostname and rotate the token if access changes. Restrict workflow edits. Holders of this token can read and approve pending PDFs.

A manual run with no pending uploads checks a blank PDF in the actual container. A scheduled run skips the container when idle. Runs handle up to three PDFs and may be delayed. Logs and artifacts must not contain documents. A scan can miss malware. Review every document before publication.

1. In Resources, attach a PDF up to 4 MB and save. The record becomes a private draft, even when replacing a published resource. To keep the existing resource available during review, create a separate draft.
2. Wait for the scheduled scan or run it manually. Refresh the editor. A clean file becomes a draft with a Current PDF link. Review and publish explicitly. A rejected file is deleted from active storage and must be replaced or cleared. Encrypted backup copies can persist for the configured retention period.
3. If a scan fails the file stays pending and cannot be downloaded from the site. Check Actions for errors, timeouts and stale ClamAV databases. A broken first job can delay the queue. Clear or replace the affected draft, or delete it.
4. To disable, stop new uploads by removing the Vercel secret and redeploying. Disable PDF_SCAN_ENABLED and clear unresolved drafts before rolling back the code. Older releases cannot read the new draft states.

The existing private CLAMAV_HOST configuration for Docker keeps synchronous scanning. No database migration or change to student forms is needed.
