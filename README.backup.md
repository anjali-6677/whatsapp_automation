# WhatsApp Automation

## Prerequisites
- Install [Node.js](https://nodejs.org/) (version 16 or higher recommended).
- `npm` is typically installed with Node.js and is required to install dependencies.

## Installation
Run the following command in the project directory to install all dependencies:

```bash
npm install
```

## Launching
Start the Electron application with:

```bash
npm start
```

This will open a desktop window where you can configure and launch the automation.

## Testing
Run all unit tests with:

```bash
npm test
```

## Updating Dependencies
Run `npm outdated` to check for updates. Apply minor and patch upgrades with `npm update`. For specific packages, run `npm install <package>@latest` and commit the updated `package-lock.json`.

## Usage
1. **Enter your country code.** Phone numbers are automatically normalized using this code, so formats like `+91XXXXXXXXXX`, `91XXXXXXXXXX`, or plain ten-digit numbers all work.
2. Click the drop zone or drag a file to choose either an `.xlsx` or `.csv` file with a column named `Phone`.
   Include a `companyName` (or `company`) column if you want personalized messages.
   The phone numbers are cleaned and written back to the file while preserving
   all other columns.
3. Optionally click **Select PDF** to attach a document or **Select Image** to attach a picture to each message.
4. Provide an optional text message and set the delay range between sends.
    You can insert `{companyName}` or `{company}` in the text and it will be
    replaced with the company name from each row. The placeholder also works with
    spaces inside the braces, e.g. `{ companyName }`, and also accepts
    `{company name}`, `{company_name}` or `{company-name}`. Messages are sent as
    long as you enter some text, even if a placeholder resolves to an empty
    string.
5. Once a message, PDF or image is selected, the **Start Automation** button becomes enabled.
   Click it and scan the QR code in the browser window to log in to WhatsApp.
6. Progress and logs will appear in the application window.
7. After processing completes, a `result_<timestamp>.xlsx` file is saved in the
   same directory as the original contacts file. It lists each phone number and
   whether the send succeeded or failed.
8. A persistent `results.json` file is also created in the contacts file's
   directory. It stores every contact with all original fields and a
   `whatsappAvailable` flag. On subsequent runs, any contact where this flag is
   `false` is skipped automatically. If a check fails due to an error, the flag
   is set to `null` so the number will be retried on the next run. Delete this
   file if you want the automation to check all numbers again.
9. Each result row also includes the `personalizedMessage` that was generated.

## Data Cleaning
1. Click the **🧹 Data Cleaner** button to expand the cleaner section.
2. Click **Select File** and choose the scraped `.xlsx` or `.csv` file.
3. Enter comma-separated whitelist and blacklist keywords.
4. Click **Clean Data** and review the summary shown.
5. Click **Load Cleaned Data** to use the cleaned file for automation.

## Disclaimer
Automating WhatsApp may violate WhatsApp's Terms of Service. Use this project responsibly and at your own risk.
# for_testing_whatsapp_automation_new_features.
# for_testing_whatsapp_automation_new_features.
