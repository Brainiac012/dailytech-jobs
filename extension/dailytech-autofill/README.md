# DailyTech Autofill (Chrome)

A Manifest V3 Chrome extension prototype for filling common job-application fields from a profile saved locally in the browser.

## Current capabilities

- Saves a basic application profile in `chrome.storage.local`.
- Runs only when the member clicks **Autofill this page**.
- Uses visible labels, placeholders, accessible labels, field names and IDs to identify common fields.
- Supports common name, email, phone, location, LinkedIn, website/portfolio, job title, experience, education, skills and summary fields.
- Dispatches input/change events for React-style forms and visually outlines fields it filled.

## Install locally

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode**.
3. Choose **Load unpacked**.
4. Select this `extension/dailytech-autofill` folder.
5. Open an employer application page, click the DailyTech Autofill extension, save your profile, then click **Autofill this page**.

## Important limitations

This is the first working prototype, not universal ATS coverage. Application websites use different field labels, custom widgets, multi-step flows and anti-automation protections. The extension deliberately does not fill passwords, CAPTCHA, file-upload controls, demographic/equal-opportunity questions, legal attestations or submit buttons. Resume files cannot be attached programmatically by a normal Chrome extension; the member must select the file themselves.

The profile is stored locally in the browser and is not currently synced with the DailyTech Jobs account. The extension requests only `activeTab`, `scripting` and `storage`; it does not continuously read browsing activity or run on every website in the background.

## Next development steps

1. Add authenticated profile sync with DailyTech Jobs using short-lived, scoped credentials.
2. Add ATS-specific adapters for Greenhouse, Lever, Ashby, Workday, iCIMS, SmartRecruiters and other common application systems.
3. Add a review panel for ambiguous fields and custom questions.
4. Add optional resume selection and job-specific answer suggestions, always requiring member review.
