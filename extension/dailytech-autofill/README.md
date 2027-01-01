# DailyTech Autofill (Chrome)

A Chrome Manifest V3 extension prototype with a resume-based AI answer assistant and one-click filling for common application fields.

## Features

- Upload a PDF or TXT resume (up to 5 MB); the file is stored in Chrome local extension storage.
- Add your own Google AI Studio Gemini API key.
- Ask an employer application question and generate a first-person draft grounded in the uploaded resume.
- Copy and edit suggested answers before using them.
- Save basic profile details locally and fill supported visible form fields on click.
- No automatic application submission, CAPTCHA handling, password filling, demographic answers, or legal attestations.

## Install

1. Download the repository ZIP and extract it.
2. Open `chrome://extensions` in Chrome and enable Developer mode.
3. Click **Load unpacked** and select this `extension/dailytech-autofill` folder (the folder containing `manifest.json`).

## Set up the AI

1. Create a Gemini API key in Google AI Studio: https://aistudio.google.com/api-keys
2. Use a model available on Google's free tier for your account and region. Free quotas and model availability can change; adding billing is not required to use an eligible free tier.
3. Paste the key into the extension and save AI settings.

The extension currently calls Gemini's GenerateContent REST endpoint using `gemini-3.8-flash`. If that model is unavailable to your key, update the model ID in `popup.js` to one shown as available in your AI Studio account.

## Privacy and limitations

The API key and resume are stored in Chrome's local extension storage on this device. When you click **Generate answer with AI**, the extension sends the resume and question to Google Gemini for processing. Review Google's current terms and data-use policy before uploading a resume, especially if it contains sensitive personal information. Never share your API key or commit it to GitHub.

This is an early version. It does not yet extract profile fields automatically from the resume, parse DOCX files, attach a resume to employer forms, or support every ATS/custom form. PDF text/image understanding is handled by Gemini when you request an answer. Always verify every generated answer against your real experience.
