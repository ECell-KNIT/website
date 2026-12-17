"use client";
export default function Failure() {
  return (
    <main className="wrap inner">
      <h2 role="alert">Something went wrong. Please try again later.</h2>
      <a className="btn" href="/">
        Back to home
      </a>
    </main>
  );
}
