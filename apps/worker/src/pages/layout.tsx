import type { FC, PropsWithChildren } from "hono/jsx";

const css = `
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7f9;color:#1b1f24}
main{max-width:430px;margin:0 auto;padding:24px 16px;min-height:100svh;display:flex;flex-direction:column;gap:16px}
.logo{width:88px;height:88px;border-radius:20px;object-fit:cover;margin:8px auto 0;display:block;background:#e5e8ec}
.badge{display:flex;align-items:center;justify-content:center;font-weight:700;font-size:28px;color:#fff;background:#0f766e}
h1{font-size:22px;text-align:center;margin:0}p.sub{text-align:center;color:#5b6570;margin:0}
.card{display:block;background:#fff;border:1px solid #e1e5ea;border-radius:16px;padding:18px;text-decoration:none;color:inherit}
.card b{display:block;font-size:17px;margin-bottom:4px}.card span{color:#5b6570;font-size:14px}
.card.off{opacity:.55;pointer-events:none}
.or{text-align:center;color:#8a949f;font-size:13px;letter-spacing:.12em}
footer{margin-top:auto;text-align:center;color:#8a949f;font-size:12px}
label{display:block;font-size:14px;font-weight:600;margin:12px 0 4px}
input,select,textarea{width:100%;font:inherit;padding:10px 12px;border:1px solid #cdd3da;border-radius:10px;background:#fff}
textarea{min-height:120px;resize:vertical}
button,.btn{display:block;width:100%;text-align:center;font:inherit;font-weight:600;padding:12px;border:0;border-radius:12px;background:#0f766e;color:#fff;margin-top:16px;text-decoration:none;cursor:pointer}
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

export const Footer = () => <footer>Pengalaman Anda membantu kami bertumbuh — Powered by ripiw.id</footer>;
