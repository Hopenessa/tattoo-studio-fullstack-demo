import { useEffect, useState } from "react";
export function Verification({
  onToken,
}: {
  apiBase: string;
  onToken: (token: string) => void;
}) {
  const [checked, setChecked] = useState(false);
  useEffect(() => () => onToken(""), [onToken]);
  return (
    <div className="verification">
      <label style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <input
          type="checkbox"
          style={{ width: "auto" }}
          checked={checked}
          onChange={(e) => {
            setChecked(e.target.checked);
            onToken(e.target.checked ? "demo-human-confirmed" : "");
          }}
        />{" "}
        Local demo verification — simulated, not a real CAPTCHA
      </label>
      <p className="notice">
        No request is sent to Cloudflare. This local-only check must never be
        used on a public server.
      </p>
    </div>
  );
}
