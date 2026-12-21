# Annual council handover

Work with the outgoing director and the institute’s server administrator. Use a private terminal on the server, inside the project directory. These examples assume Docker Compose. Replace example usernames with a separate account for each person.

## 1. Check the site and backups together

- [ ] Open the website and the council panel. Confirm the contact mailbox, domain renewal date, recovery contacts and who controls the server.
- [ ] Run the checks below. The maintenance service can see both the site files and the backup archive.
- [ ] Check each PASS or FAIL line. A backup over 36 hours old, under 100 MiB of free space, missing mail setup or pending migrations needs attention. Ask the server administrator to investigate any failure before handover.

```sh
docker compose exec maintenance npm run cli -- doctor
docker compose exec maintenance ls -lh /backups
docker compose exec maintenance npm run cli -- backup --keep 14
```

- [ ] Confirm an encrypted copy is stored off the server. New archives use AES-256-GCM encryption. Legacy archives may contain readable personal information. Keep the matching release, backup encryption key and existing SECRET_KEY separately in institute-controlled secure storage. Confirm two authorised custodians can retrieve them. Never paste these into chat, a repository or meeting notes. Changing the key breaks recovery, authenticator secrets and signed links.

## 2. Give incoming operators their own access

- [ ] Agree on the smallest role each person needs. A director controls the whole panel. An editor publishes content. A reviewer handles submissions. A gate operator manages attendance.
- [ ] Create and enroll one person at a time. Have them enter a unique password privately. Enter the displayed setup key in their authenticator app as a time-based code, SHA-1, six digits, 30 seconds. Confirm the first code at the prompt and wait for the next code to sign in at `/admin`.

```sh
docker compose run --rm admin-cli create-admin newdirector director
docker compose run --rm admin-cli enroll-totp newdirector
```

- [ ] Confirm the incoming director can sign in, see the right sections and sign out. Confirm a second trusted operator has recovery access. Keep a list of names and roles without passwords or codes.
- [ ] For a replacement phone, verify the person's identity first. Repeat enrollment with the following command. Successful replacement revokes existing sessions.

```sh
docker compose run --rm admin-cli enroll-totp newdirector --replace
```

## 3. Rehearse recovery in isolation

- [ ] Ask the server administrator to prepare a separate test installation with PostgreSQL 17, the matching release and key, no public access and outgoing mail blocked. Confirm the server name together. Never run the rehearsal on the live installation.
- [ ] Use an encrypted off-site copy and follow the [restore drill](OPERATIONS.md#restore-drill). The administrator stops the test web and mail services, checks the archive and types RESTORE on the test installation only.
- [ ] Verify a council login, a private photo, a certificate and a public page. Check that previously deleted students and revoked access have been handled before any real recovery. Record the archive date, outcome and recovery time. Securely remove the test copy afterward.

## 4. Review the August intake

- [ ] Study years advance automatically. Confirm ACADEMIC_YEAR_START_MONTH is 8 unless the institute changes the session. Compare the branch table in `lib/identity.ts` with the registrar’s latest list. Ask a developer to update it and run the tests if codes changed.
- [ ] Check a regular, lateral-entry and MCA login with consenting students. Check a graduate can still view certificates. A director can use **Students**, find a verified roll and set the offset to -1 for one repeated year or 0 to reset. Recheck the displayed year.
- [ ] Update the council roster, mailbox, privacy contact, recruitment dates and alumni permissions. Test a registration, ticket scan and manual roll entry.

## 5. Close the handover

- [ ] After the replacement accounts work, disable every outgoing operator. Verify their old sessions no longer work.

```sh
docker compose run --rm admin-cli disable olddirector
```

- [ ] Remove outgoing access to server administration, mail, DNS and backup storage. Transfer recovery ownership. Record the date, directors and unresolved issues with the professor in charge.
