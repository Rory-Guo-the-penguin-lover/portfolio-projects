(() => {
  const form = document.querySelector("#draft");
  const topic = document.querySelector("#topic");
  const to = document.querySelector("#to");
  const message = document.querySelector("#message");
  const counter = document.querySelector("#draft-count");
  const draftLimit = 800;
  const status = document.querySelector("#draft-status");
  const copyStatus = document.querySelector("#copy-status");
  const prompts = {
    thornhill: "Hello Project Par, could you please share session times and availability for youth golf at Thornhill Community Centre?",
    angus: "Hello Project Par, could you please share session times and availability for youth golf at Angus Glen Community Centre?",
    volunteer: "Hello Project Par, I’d like to volunteer. How can I get involved?",
    donate: "Hello Project Par, I’d like to make a donation. What is the best way to help?",
  };
  let priorPrompt = "";

  function updateTopic() {
    const nextPrompt = prompts[topic.value] || "";
    if (!message.value.trim() || message.value === priorPrompt) message.value = nextPrompt;
    priorPrompt = nextPrompt;
    to.selectedIndex = ["organization", "volunteer", "donate"].includes(topic.value) ? 1 : 0;
    clearFeedback();
  }
  function clearFeedback() {
    const length = message.value.length;
    counter.textContent = `${length} of ${draftLimit} characters`;
    counter.classList.toggle("over-limit", length > draftLimit);
    message.removeAttribute("aria-invalid");
    status.classList.remove("error");
    status.textContent = "";
  }
  function validate(forEmail = false) {
    clearFeedback();
    let error;
    if (!message.value.trim()) {
      error = "Enter a message first.";
    } else if (forEmail && message.value.length > draftLimit) {
      error = `Shorten your draft to ${draftLimit} characters or copy the full message into your email app.`;
    }
    if (!error) return true;
    message.setAttribute("aria-invalid", "true");
    status.classList.add("error");
    status.textContent = error;
    message.focus();
    return false;
  }
  async function copy(text, output, success, fallback) {
    try {
      await navigator.clipboard.writeText(text);
      output.textContent = success;
    } catch {
      output.textContent = fallback;
    }
  }
  for (const button of document.querySelectorAll("[data-copy]")) {
    button.hidden = false;
    button.addEventListener("click", () => {
      copy(button.dataset.copy, copyStatus, `Copied ${button.dataset.copy}`, "Select and copy the email address above.");
    });
  }
  form.noValidate = true;
  form.hidden = false;
  topic.addEventListener("change", updateTopic);
  form.addEventListener("input", clearFeedback);
  for (const link of document.querySelectorAll("[data-topic]")) {
    link.addEventListener("click", event => {
      event.preventDefault();
      topic.value = link.dataset.topic;
      updateTopic();
      form.scrollIntoView({ block: "start" });
      message.focus({ preventScroll: true });
    });
  }
  form.querySelector(".copy-message").addEventListener("click", () => {
    if (!validate()) return;
    copy(message.value.trim(), status, "Message copied.", "Select the message above and copy it manually.");
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!validate(true)) return;
    const subject = "Project Par – " + topic.selectedOptions[0].text;
    const body = message.value.trim().replaceAll("\n", "\r\n");
    status.textContent = `Send the draft in your email app. If it didn’t open, copy your message and email ${to.value}.`;
    window.location.href = `mailto:${to.value}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });

  const requested = new URLSearchParams(location.search).get("topic");
  if ([...topic.options].some(option => option.value === requested)) {
    topic.value = requested;
    updateTopic();
    if (window.matchMedia("(max-width: 740px)").matches) form.scrollIntoView({ block: "start" });
  }
})();
