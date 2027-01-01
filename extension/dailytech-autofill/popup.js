const form = document.getElementById("profile-form");
const statusNode = document.getElementById("status");
const fields = ["fullName","email","phone","location","linkedin","website","jobTitle","experience","education","skills","summary"];

function showStatus(message, isError = false) {
  statusNode.textContent = message;
  statusNode.style.color = isError ? "#b42318" : "#53617a";
}

async function loadProfile() {
  const saved = await chrome.storage.local.get("dailytechProfile");
  const profile = saved.dailytechProfile || {};
  for (const field of fields) {
    const input = form.elements.namedItem(field);
    if (input) input.value = profile[field] || "";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const profile = {};
  for (const field of fields) profile[field] = String(form.elements.namedItem(field)?.value || "").trim();
  await chrome.storage.local.set({ dailytechProfile: profile });
  showStatus("Profile saved on this device. It is not uploaded to DailyTech Jobs.");
});

document.getElementById("autofill").addEventListener("click", async () => {
  const { dailytechProfile } = await chrome.storage.local.get("dailytechProfile");
  if (!dailytechProfile || !Object.values(dailytechProfile).some(value => String(value || "").trim())) {
    showStatus("Save your profile first, then try autofill.", true);
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || "")) {
    showStatus("Open an employer application page in this tab first.", true);
    return;
  }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [dailytechProfile],
      func: (profile) => {
        const norm = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const aliases = {
          fullName: ["name", "full name", "your name", "legal name", "candidate name"],
          email: ["email", "email address", "e mail"],
          phone: ["phone", "phone number", "mobile", "telephone"],
          location: ["location", "city", "current location", "address", "where are you based"],
          linkedin: ["linkedin", "linkedin url", "linkedin profile"],
          website: ["website", "portfolio", "personal website", "github", "github url"],
          jobTitle: ["current title", "job title", "current role", "professional title"],
          experience: ["years of experience", "experience", "total experience"],
          education: ["education", "school", "university", "degree"],
          skills: ["skills", "technical skills", "key skills"],
          summary: ["summary", "professional summary", "about you", "about yourself", "bio"]
        };
        const labelText = (el) => {
          const parts = [];
          if (el.labels) for (const label of el.labels) parts.push(label.innerText);
          if (el.id) {
            const linked = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
            if (linked) parts.push(linked.innerText);
          }
          const parent = el.closest("label");
          if (parent) parts.push(parent.innerText);
          parts.push(el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.name, el.id);
          return norm(parts.filter(Boolean).join(" "));
        };
        const candidates = [...document.querySelectorAll("input:not([type]),input[type='text'],input[type='email'],input[type='tel'],input[type='url'],textarea")];
        let filled = 0;
        const skipped = [];
        for (const el of candidates) {
          if (el.disabled || el.readOnly || el.type === "hidden" || el.type === "password" || el.closest('[aria-hidden="true"]')) continue;
          const descriptor = labelText(el);
          let chosen = null;
          for (const [key, words] of Object.entries(aliases)) {
            if (profile[key] && words.some(word => descriptor.includes(norm(word)))) { chosen = key; break; }
          }
          if (!chosen || !String(profile[chosen]).trim()) continue;
          const value = String(profile[chosen]);
          const setter = Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")?.set;
          if (setter) setter.call(el, value); else el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          el.style.outline = "2px solid #16a36a";
          el.style.outlineOffset = "1px";
          filled++;
        }
        return { filled, page: location.hostname };
      }
    });
    const result = results?.[0]?.result;
    showStatus(result ? "Filled " + result.filled + " field(s) on " + result.page + ". Review every value before submitting." : "The page did not return an autofill result.", !result);
  } catch (error) {
    showStatus("Could not access this page. Some browser or employer pages block extensions.", true);
  }
});

loadProfile();