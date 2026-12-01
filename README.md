# Fruit Tracker

A mobile-first static site for logging fruit trees around the neighborhood.
Entries (GPS, date/time, name, description, up to 3 photos) are saved to a
Google Sheet, and photos go to a Google Drive folder.

## Structure

```
fruit-tracker/
├── index.html              Page shell
├── config/app.json         General settings and field definitions
├── assets/css/styles.css   Mobile-first, adaptive layout
├── assets/js/app.js        Form builder, GPS, photos, submit
├── apps-script/Code.gs     Google Apps Script backend (Sheet + Drive)
└── README.md
```

## Setup

### 1. Google Sheet and Drive folder

1. Create a Google Sheet. Copy its ID from the URL:
   `https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit`
2. Create a Drive folder for photos. Copy its ID from the folder URL:
   `https://drive.google.com/drive/folders/<FOLDER_ID>`

### 2. Apps Script backend

1. Go to https://script.google.com and create a new project.
2. Replace the contents of `Code.gs` with `apps-script/Code.gs`.
3. Open **Project Settings > Script Properties** and add:
   - `SHEET_ID`: the Sheet ID
   - `PHOTO_FOLDER_ID`: the Drive folder ID
   - `API_TOKEN`: a long random string (e.g. from a password generator)
4. Click **Deploy > New deployment**, choose **Web app**, and set:
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Copy the Web app URL that ends in `/exec`.

### 3. Configure the site

Edit `config/app.json`:

- `backend.endpointUrl`: the `/exec` URL from step 2
- `backend.apiToken`: the same token as the `API_TOKEN` script property

### 4. Run it

- **Locally:** `python3 -m http.server 8000`, then open `http://localhost:8000`
  on your computer. For a phone on the same Wi-Fi, use a tunnel or host it
  (GPS requires HTTPS on phones).
- **Hosted:** Push to GitHub and enable **GitHub Pages** on the repo. It serves
  over HTTPS, so GPS and camera work on mobile.

## Customizing fields

Fields are defined in `config/app.json` under `fields`. Each field has:

| Attribute     | Applies to      | Meaning                                              |
|---------------|-----------------|------------------------------------------------------|
| `key`         | all             | Column identifier; must be unique                    |
| `label`       | all             | Text shown to the user and used as the sheet header  |
| `type`        | all             | `text`, `textarea`, `geolocation`, `datetime`, `photos` |
| `required`    | all             | Blocks saving when empty                             |
| `auto`        | auto fields     | Marks the field as automatically collected           |
| `unique`      | text            | Server rejects duplicates (case-insensitive)         |
| `maxLength`   | text, textarea  | Character limit                                      |
| `placeholder` | text, textarea  | Hint text                                            |
| `rows`        | textarea        | Initial height in rows                               |
| `help`        | text, photos    | Helper text under the field                          |
| `maxCount`    | photos          | Maximum number of photos                             |
| `accept`      | photos          | File types accepted (default `image/*`)              |

To add a text field, add an entry with `"type": "text"`. The sheet column is
created automatically on the first save. If you change the field order or add
fields to a sheet that already has data, update the header row to match.

## Notes and limitations

- **Token security:** The site is static, so `apiToken` is visible to anyone who
  views the page source. It deters casual misuse, but it is not real security.
  Anyone with the Web app URL can post entries, so keep the URL private.
- **Redeploying the backend:** After editing `Code.gs`, use **Deploy > Manage
  deployments > Edit > New version** so the `/exec` URL keeps working.
- **Photo sharing:** Uploaded photos are set to "anyone with the link can view."
  Change `setSharing` in `Code.gs` if you prefer private files.
- **Payload size:** Photos are resized to 1600px and compressed to JPEG, which
  keeps each request small. Adjust `config/app.json` > `images` if needed.
