# Fruit Tracker

A mobile-first site for logging fruit trees around the neighborhood. Each entry
records GPS location, date and time, the tree's name, species and variety,
a description, harvest season dates, and up to 3 photos. Entries are saved to a
Google Sheet, and photos go to a Google Drive folder.

## Structure

```
fruit-tracker/
├── index.html              The page
├── app.js                  Form, GPS, photos, and submit logic
├── app.json                Settings and field definitions
├── styles.css              Page styles
├── apps-script/Code.gs     Google Apps Script backend (Sheet + Drive)
└── README.md
```

## Setup

### 1. Google Sheet and Drive folder

1. Create a Google Sheet. Copy its ID from the URL:
   `https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit`
    13C2akNrjlGHq9pSwWpYeQFPZ_zzho_0I3pfvfspA7Dc
2. Create a Drive folder for photos. Copy its ID from the folder URL:
   `https://drive.google.com/drive/folders/<FOLDER_ID>`
    1A9SxlxJzKtYd387qekDeDuZlTWZeM6Tc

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

Edit `app.json`:

- `backend.endpointUrl`: the `/exec` URL from step 2
- `backend.apiToken`: the same token as the `API_TOKEN` script property

### 4. Run it

- **Locally:** `python3 -m http.server 8000` from the project folder, then open
  `http://localhost:8000`. The page loads `app.json`, so it must be served
  over HTTP rather than opened from disk.
- **Hosted:** Push to GitHub and enable **GitHub Pages** on the repo. It serves
  over HTTPS, so GPS and camera work on mobile.

## Settings

The page always loads its settings from `app.json`, in the same folder as
`index.html`. If the file can't be loaded within 2 seconds, the page shows the
reason instead of the form. Serve the folder over HTTP; opening `index.html`
directly from disk won't load `app.json`.

## Customizing fields

Fields are defined in `app.json` under `fields`, and grouped boxes are
defined under `groups`.

| Attribute     | Applies to        | Meaning                                                              |
|---------------|-------------------|----------------------------------------------------------------------|
| `key`         | all               | Identifier for the field; must be unique. Also the sheet column name source |
| `label`       | all               | Text shown to the user and used as the sheet header                  |
| `type`        | all               | `text`, `textarea`, `date`, `select`, `geolocation`, `datetime`, `photos` |
| `required`    | all               | Blocks saving when empty. Shown with `*` after the label             |
| `group`       | all               | Places the field in a boxed group defined under `groups`             |
| `wide`        | all               | Spans the full row inside its group                                  |
| `auto`        | geolocation, datetime | Marks the field as automatically collected                       |
| `unique`      | text              | Server rejects duplicates (case-insensitive)                         |
| `maxLength`   | text, textarea    | Character limit                                                      |
| `placeholder` | text, textarea    | Hint text                                                            |
| `rows`        | textarea          | Initial height in rows                                               |
| `options`     | select            | List of choices, shown in the order given                            |
| `prefill`     | date              | `"today"` fills the field with today's date (local time)            |
| `afterField`  | date              | Rejects a value earlier than the named field's value                 |
| `showWhen`    | any               | `{"key": "...", "equals": "..."}`: shows the field only when the named field has that value |
| `help`        | all               | Helper text under the field                                          |
| `maxCount`    | photos            | Maximum number of photos                                             |
| `accept`      | photos            | File types accepted (default `image/*`)                              |
| `capture`     | photos            | `"environment"` opens the rear camera directly instead of a file picker (one photo per tap) |

Groups are defined like this:

```json
"groups": {
  "tree": { "label": "Tree" }
}
```

Adding a field creates its sheet column on the first save only. For a sheet that
already has data, add the column header yourself, in the same order as the fields
in `app.json`.

## Notes and limitations

- **Token security:** The site is static, so `apiToken` is visible to anyone who
  views the page source. It deters casual misuse, but it is not real security.
  Anyone with the Web app URL can post entries, so keep the URL private.
- **Addresses:** Each entry's GPS location is converted to a street address by
  Apps Script's built-in geocoder and saved in the sheet's **Address** column. The
  first time you deploy this version, Apps Script asks you to authorize access to
  Google Maps. Approve it, or the address column stays blank. The sheet also needs
  an **Address** column, placed before **Saved at (server)**, if it already has data.
- **Redeploying the backend:** After editing `Code.gs`, use **Deploy > Manage
  deployments > Edit > New version** so the `/exec` URL keeps working.
- **Photo sharing:** Uploaded photos are set to "anyone with the link can view."
  Change `setSharing` in `Code.gs` if you prefer private files.
- **Payload size:** Photos are resized to 1600px and compressed to JPEG, which
  keeps each request small. Adjust `app.json` > `images` if needed.
