(function () {
  const cfg = window.DANUBE_CONFIG || {};
  document.getElementById("year").textContent = new Date().getFullYear();

  // Contact buttons next to the form
  const list = document.getElementById("contactList");
  const addContact = (href, label) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = href;
    a.textContent = label;
    if (href.startsWith("http")) { a.target = "_blank"; a.rel = "noopener"; }
    li.appendChild(a);
    list.appendChild(li);
  };
  if (cfg.whatsapp) {
    addContact("https://wa.me/" + cfg.whatsapp, "💬 Chat on WhatsApp");
    addContact("tel:+" + cfg.whatsapp, "📞 Call +" + cfg.whatsapp);
  }
  if (cfg.email) addContact("mailto:" + cfg.email, "✉️ " + cfg.email);

  // Demo form
  const form = document.getElementById("demoForm");
  const status = document.getElementById("formStatus");
  const btn = document.getElementById("submitBtn");

  const setStatus = (msg, kind) => {
    status.textContent = msg;
    status.className = "form-status" + (kind ? " " + kind : "");
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (data.website) return; // bot trap

    // Validate
    let bad = null;
    form.querySelectorAll("input[required]").forEach((el) => {
      const empty = !el.value.trim();
      el.classList.toggle("invalid", empty);
      if (empty && !bad) bad = el;
    });
    const phone = (data.phone || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    const phoneEl = document.getElementById("f-phone");
    if (!bad && !/^[6-9]\d{9}$/.test(phone)) {
      phoneEl.classList.add("invalid");
      bad = phoneEl;
      setStatus("Please enter a valid 10-digit mobile number.", "err");
      bad.focus();
      return;
    }
    if (bad) {
      setStatus("Please fill in the fields marked *.", "err");
      bad.focus();
      return;
    }
    data.phone = phone;
    delete data.website;

    // No sheet set up yet → open WhatsApp with the details
    if (!cfg.formEndpoint) {
      if (!cfg.whatsapp) {
        setStatus("The form isn't connected yet. Please call or email us.", "err");
        return;
      }
      const text =
        "Demo request\n" +
        "Name: " + data.name + "\nSchool: " + data.school + "\nRole: " + data.role +
        "\nStudents: " + data.students + "\nPhone: " + data.phone + "\nCity: " + data.city +
        (data.message ? "\nNote: " + data.message : "");
      window.open("https://wa.me/" + cfg.whatsapp + "?text=" + encodeURIComponent(text), "_blank", "noopener");
      setStatus("WhatsApp opened. Press send there to reach us.", "ok");
      return;
    }

    btn.disabled = true;
    setStatus("Sending…");
    try {
      // text/plain avoids a CORS preflight, which Apps Script doesn't answer
      await fetch(cfg.formEndpoint, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ ...data, page: location.href }),
      });
      form.reset();
      setStatus("Thank you! We'll call you within one working day.", "ok");
    } catch (err) {
      setStatus("Couldn't send. Please check your internet and try again.", "err");
    } finally {
      btn.disabled = false;
    }
  });

  form.addEventListener("input", (e) => e.target.classList.remove("invalid"));
})();
