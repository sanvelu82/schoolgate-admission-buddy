# Danube business website (product.svvhitech.in)

A plain HTML/CSS/JS site with no build step. It only does one job: tell schools what
Danube does and collect **Book a demo** requests. There is no online payment. You send a
quote after the demo and get paid by bank transfer or UPI.

```
product-site/
  index.html          the page
  styles.css          design
  script.js           form logic (don't need to edit)
  config.js           ← EDIT: your WhatsApp number, email, form URL
  favicon.svg         logo mark
  apps-script/        Google Sheet receiver for demo requests
```

## 1. Fill in your contact details

Open `config.js` and set `whatsapp` (for example `919876543210`) and `email`.

## 2. Save demo requests to a Google Sheet (free)

1. Create a new Google Sheet, for example "Danube demo requests".
2. **Extensions → Apps Script**, delete what's there, paste `apps-script/demo-form.gs`.
   Put your email in `NOTIFY_EMAIL` if you want an email for each request.
3. **Deploy → New deployment → Web app**. Execute as: *Me*. Who has access: *Anyone*.
4. Copy the Web app URL (it ends in `/exec`) into `formEndpoint` in `config.js`.

Until step 4 is done, the form opens WhatsApp with the details filled in.

## 3. Put it on product.svvhitech.in (Vercel)

1. In Vercel: **Add New → Project**, pick this GitHub repo, and set **Root Directory** to
   `product-site`. Framework preset: *Other*. There's no build command.
2. Project → **Settings → Domains** → add `product.svvhitech.in`.
3. Where svvhitech.in's DNS is managed, add the record Vercel shows. Usually:
   `CNAME  product  →  cname.vercel-dns.com`

Note: Vercel's free Hobby plan is for non-commercial use only. A business site and paid
school portals need the **Pro** plan ($20/month).

## Preview on your computer

Open `index.html` in a browser. That's all.
