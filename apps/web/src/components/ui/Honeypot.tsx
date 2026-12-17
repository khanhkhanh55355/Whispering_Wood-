"use client";
export function Honeypot() {
  return (
    <div className="ww-honeypot" aria-hidden="true">
      <label>
        Website
        <input name="website" type="text" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}
