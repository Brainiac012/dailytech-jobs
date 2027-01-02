const form = document.getElementById("profile-form");
const profileStatus = document.getElementById("profile-status");
const aiStatus = document.getElementById("ai-status");
const fields = ["fullName","email","phone","location","linkedin","website","jobTitle","experience","education","skills","summary"];
let resumeData = null;

function status(node, message, error = false) {
  node.textContent = message;
  node.style.color = error ? "#b42318" : "#53617a";
}

async function loadSaved() {
  const saved = await chrome.storage.local.get(["dailytechProfile","dailytechApiKey","dailytechResume"]);
  const profile = saved.dailytechProfile || {};
  for (const field of fields) {
    const input = form.elements.namedItem(field);
    if (input) input.value = profile[field] || "";
  }
  document.getElementById("api-key").value = saved.dailytechApiKey || "";
  resumeData = saved.dailytechResume || null;
  if (resumeData) document.getElementById("resume-name").textContent = resumeData.name;
  status(aiStatus, resumeData ? "Resume loaded. Add a question to generate an answer." : "Upload your resume and add your API key to get started.");
}

document.getElementById("resume-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["application/pdf","text/plain"].includes(file.type) && !/\.(pdf|txt)$/i.test(file.name)) {
    status(aiStatus, "Please upload a PDF or TXT resume.", true); return;
  }
  if (file.size > 5 * 1024 * 1024) {
    status(aiStatus, "This file is over 5 MB. Please choose a smaller resume.", true); return;
  }
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    resumeData = { name:file.name, mimeType:file.type === "text/plain" ? "text/plain" : "application/pdf", dataUrl };
    await chrome.storage.local.set({ dailytechResume: resumeData });
    document.getElementById("resume-name").textContent = file.name;
    status(aiStatus, "Resume saved locally. It will be sent to Gemini only when you request an answer.");
  } catch {
    status(aiStatus, "Could not read this file. Please try another PDF or TXT file.", true);
  }
});

const saveAiButton = document.getElementById("save-ai");
saveAiButton.addEventListener("click", async (event) => {
  event.preventDefault();
  event.stopPropagation();
  const key = document.getElementById("api-key").value.trim();
  saveAiButton.disabled = true;
  saveAiButton.textContent = "Saving…";
  try {
    await chrome.storage.local.set({ dailytechApiKey: key });
    const check = await chrome.storage.local.get("dailytechApiKey");
    if ((check.dailytechApiKey || "") !== key) throw new Error("Chrome did not confirm the saved setting.");
    status(aiStatus, key ? "AI settings saved in this browser." : "API key cleared. Add one to use AI.");
  } catch (error) {
    status(aiStatus, error?.message || "Could not save settings. Reload the extension and try again.", true);
  } finally {
    saveAiButton.disabled = false;
    saveAiButton.textContent = "Save AI settings";
  }
});

document.getElementById("generate").addEventListener("click", async () => {
  const key = document.getElementById("api-key").value.trim();
  const question = document.getElementById("question").value.trim();
  if (!resumeData) return status(aiStatus, "Upload your resume first.", true);
  if (!key) return status(aiStatus, "Add your free Google AI Studio API key first.", true);
  if (!question) return status(aiStatus, "Paste the employer's question first.", true);
  const button = document.getElementById("generate");
  button.disabled = true; button.textContent = "Generating…";
  status(aiStatus, "DailyTech AI is reading your resume and preparing a grounded draft.");
  try {
    const base64 = resumeData.dataUrl.split(",")[1];
    const prompt = "You are DailyTech Autofill, a careful job-application assistant. Answer the employer question using ONLY facts supported by the candidate's resume. Do not invent employers, dates, degrees, skills, achievements, metrics, certifications, or experience. If the resume does not contain enough information, say what is missing and ask the candidate to add it; do not guess. Write in first person, natural professional language, concise and specific. Return only the suggested answer, without quotation marks or commentary.\\n\\nEmployer question:\\n" + question;
    const parts = [{text:prompt}];
    if (resumeData.mimeType === "application/pdf") {
      parts.unshift({inline_data:{mime_type:"application/pdf",data:base64}});
    } else {
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      const resumeText = new TextDecoder("utf-8").decode(bytes);
      parts.unshift({text:"Candidate resume:\\n" + resumeText});
    }

    const models = ["gemini-3.8-flash","gemini-helium"];
    let answer = "";
    let lastError = null;
    for (const model of models) {
      let modelSucceeded = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
            method:"POST",
            headers:{"Content-Type":"application/json","x-goog-api-key":key},
            body:JSON.stringify({contents:[{parts}],generationConfig:{temperature:0.35,maxOutputTokens:700}})
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            const message = payload.error?.message || "Gemini request failed (" + response.status + ").";
            const error = new Error(message);
            error.status = response.status;
            throw error;
          }
          answer = (payload.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("\\n").trim();
          if (!answer) throw new Error("The AI returned no answer. Try again or shorten the question.");
          modelSucceeded = true;
          break;
        } catch (error) {
          lastError = error;
          const retryable = error.status === 503 || error.status === 500 || error.status === 502 || error.status === 504;
          if (!retryable) throw error;
          if (attempt === 0) {
            status(aiStatus, model + " is busy. Retrying once…");
            await new Promise(resolve => setTimeout(resolve, 1200));
          }
        }
      }
      if (modelSucceeded) break;
      status(aiStatus, model + " is busy. Trying the other available model…");
    }
    if (!answer) {
      if (lastError?.status === 503 || lastError?.status === 500 || lastError?.status === 502 || lastError?.status === 504) {
        throw new Error("Both available Gemini models are temporarily busy. Your resume and settings are safe. Please wait a minute and try again.");
      }
      throw lastError || new Error("Gemini could not generate an answer. Please try again.");
    }
    document.getElementById("answer").value = answer;
    status(aiStatus, "Draft ready. Check every detail against your real experience before using it.");
  } catch (error) {
    status(aiStatus, error.message || "Could not reach Gemini. Check your connection and API key.", true);
  } finally {
    button.disabled = false; button.textContent = "✦ Generate answer with AI";
  }
});

document.getElementById("copy-answer").addEventListener("click", async () => {
  const answer = document.getElementById("answer").value;
  if (!answer) return status(aiStatus, "Generate an answer first.", true);
  try { await navigator.clipboard.writeText(answer); status(aiStatus, "Answer copied. Review it before pasting."); }
  catch { status(aiStatus, "Copy failed. Select the answer and copy it manually.", true); }
});
document.getElementById("clear-answer").addEventListener("click", () => {
  document.getElementById("answer").value = "";
  status(aiStatus, "Answer cleared.");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const profile = {};
  for (const field of fields) profile[field] = String(form.elements.namedItem(field)?.value || "").trim();
  await chrome.storage.local.set({ dailytechProfile:profile });
  status(profileStatus, "Profile saved on this device.");
});

document.getElementById("autofill").addEventListener("click", async () => {
  const {dailytechProfile} = await chrome.storage.local.get("dailytechProfile");
  if (!dailytechProfile || !Object.values(dailytechProfile).some(value => String(value || "").trim())) {
    status(profileStatus, "Save your profile first, then try autofill.", true); return;
  }
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab?.id || !/^https?:/.test(tab.url || "")) {
    status(profileStatus, "Open an employer application page in this tab first.", true); return;
  }
  try {
    const results = await chrome.scripting.executeScript({
      target:{tabId:tab.id}, args:[dailytechProfile],
      func:(profile) => {
        const norm = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
        const aliases = {
          fullName:["full name","your name","legal name","candidate name","name"],
          email:["email address","e mail","email"], phone:["phone number","mobile","telephone","phone"],
          location:["current location","where are you based","location","city","address"],
          linkedin:["linkedin profile","linkedin url","linkedin"],
          website:["personal website","portfolio","website","github url","github"],
          jobTitle:["current title","job title","current role","professional title"],
          experience:["years of experience","total experience","experience"],
          education:["education","university","degree","school"],
          skills:["technical skills","key skills","skills"],
          summary:["professional summary","about yourself","about you","summary","bio"]
        };
        const getDescriptor = el => {
          const bits = [];
          if (el.labels) for (const label of el.labels) bits.push(label.innerText);
          if (el.id) {
            const linked = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
            if (linked) bits.push(linked.innerText);
          }
          const parent = el.closest("label");
          if (parent) bits.push(parent.innerText);
          bits.push(el.getAttribute("aria-label"),el.getAttribute("placeholder"),el.name,el.id);
          return norm(bits.filter(Boolean).join(" "));
        };
        const candidates = [...document.querySelectorAll("input:not([type]),input[type='text'],input[type='email'],input[type='tel'],input[type='url'],textarea")];
        let filled = 0;
        for (const el of candidates) {
          if (el.disabled || el.readOnly || el.type === "hidden" || el.type === "password" || el.closest('[aria-hidden="true"]')) continue;
          const descriptor = getDescriptor(el);
          let chosen = null;
          for (const [key,words] of Object.entries(aliases)) {
            if (profile[key] && words.some(word => descriptor === norm(word) || descriptor.includes(" " + norm(word) + " "))) { chosen = key; break; }
          }
          if (!chosen || !String(profile[chosen]).trim()) continue;
          const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto,"value")?.set;
          if (setter) setter.call(el,String(profile[chosen])); else el.value = String(profile[chosen]);
          el.dispatchEvent(new Event("input",{bubbles:true}));
          el.dispatchEvent(new Event("change",{bubbles:true}));
          el.style.outline = "2px solid #16a36a"; el.style.outlineOffset = "1px"; filled++;
        }
        return {filled,page:location.hostname};
      }
    });
    const result = results?.[0]?.result;
    status(profileStatus,result ? "Filled " + result.filled + " field(s) on " + result.page + ". Review every value." : "No autofill result returned.",!result);
  } catch {
    status(profileStatus,"Could not access this page. Some employer forms block extension access.",true);
  }
});

loadSaved();