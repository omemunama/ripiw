import type { FC, PropsWithChildren } from "hono/jsx";

const css = `
*{box-sizing:border-box}
body{margin:0;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f8fafc;color:#111827;-webkit-font-smoothing:antialiased}
main{max-width:430px;margin:0 auto;padding:32px 16px 24px;min-height:100svh;display:flex;flex-direction:column;gap:16px}
.top{text-align:center;padding-top:8px}
.logo{display:block;width:56px;height:56px;margin:0 auto 28px;border-radius:16px;object-fit:cover;background:#e5e7eb;box-shadow:0 0 0 4px #eff6ff}
.logo.badge{display:flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#3b82f6,#1d4ed8)}
h1{font-size:28px;line-height:1.2;font-weight:800;letter-spacing:-.01em;margin:0 0 12px}
p.sub{color:#4b5563;font-size:15px;line-height:1.5;margin:0 auto;max-width:300px}
.choices{margin:auto 0;display:flex;flex-direction:column;gap:12px}
.card{display:flex;align-items:center;gap:14px;background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:16px;text-decoration:none;color:inherit;box-shadow:0 1px 3px rgba(15,23,42,.04)}
.card:active{background:#f9fafb}
.card .ico{flex:none;width:48px;height:48px;border-radius:14px;display:flex;align-items:center;justify-content:center}
.ico.blue{background:#eff6ff;color:#2563eb}.ico.green{background:#ecfdf5;color:#10b981}
.card .txt{flex:1;min-width:0}
.card b{display:block;font-size:15px;font-weight:700;margin-bottom:2px}
.card span.d{display:block;color:#4b5563;font-size:13px;line-height:1.4}
.card .go{flex:none;width:32px;height:32px;border-radius:50%;background:#f1f5f9;color:#475569;display:flex;align-items:center;justify-content:center}
.card.off{opacity:.55;pointer-events:none}
.or{display:flex;align-items:center;gap:12px;color:#6b7280;font-size:11px;font-weight:600;letter-spacing:.12em}
.or::before,.or::after{content:"";flex:1;height:1px;background:#e5e7eb}
footer{margin-top:auto;text-align:center;color:#4b5563;font-size:12px;line-height:1.8}
footer .l1{display:flex;align-items:center;justify-content:center;gap:6px}
footer .l2{color:#6b7280;display:flex;align-items:center;justify-content:center;gap:6px;margin-top:2px}footer .brandlogo{height:26px;width:auto;display:block}
label{display:block;font-size:14px;font-weight:600;margin:12px 0 4px}
input,select,textarea{width:100%;font:inherit;padding:10px 12px;border:1px solid #d1d5db;border-radius:12px;background:#fff}
textarea{min-height:120px;resize:vertical}
button,.btn{display:block;width:100%;text-align:center;font:inherit;font-weight:600;padding:13px;border:0;border-radius:14px;background:#2563eb;color:#fff;margin-top:16px;text-decoration:none;cursor:pointer}
p.priv{font-size:12px;line-height:1.5;color:#6b7280;margin:10px 0 0}p.priv a{color:inherit;text-decoration:underline}
label.chk{display:flex;gap:10px;align-items:flex-start;font-weight:500;font-size:13px;color:#4b5563;margin-top:14px}
label.chk input{width:auto;margin-top:2px;flex:none}
.mut-s{color:#6b7280;font-size:12px;line-height:1.5;margin:6px 0 0}
.btn.wa{background:#16a34a}.err{color:#b42318;font-size:13px;margin:4px 0 0}
`;

export const Layout: FC<PropsWithChildren<{ title: string }>> = ({ title, children }) => (
  <html lang="id">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width,initial-scale=1" />
      <meta name="robots" content="noindex" />
      <title>{title}</title>
      <style dangerouslySetInnerHTML={{ __html: css }} />
    </head>
    <body>
      <main>{children}</main>
    </body>
  </html>
);

const Sparkle = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="#2563eb" aria-hidden="true">
    <path d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zm7 11l.9 2.6L22.5 16.5l-2.6.9L19 20l-.9-2.6-2.6-.9 2.6-.9L19 13zM6 14l.7 2.3L9 17l-2.3.7L6 20l-.7-2.3L3 17l2.3-.7L6 14z" />
  </svg>
);

export const Footer = () => (
  <footer>
    <div class="l1"><Sparkle />Pengalaman Anda membantu kami bertumbuh</div>
    <div class="l2">Powered by <img class="brandlogo" src="/brand/logo.png" alt="ripiw.id" width="113" height="26" /></div>
  </footer>
);
