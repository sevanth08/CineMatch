import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("CineMatch failed to render:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main style={{ minHeight: "100vh", display: "grid", placeContent: "center", gap: "12px", padding: "24px", background: "#090a0f", color: "#eee9df", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
          <h1 style={{ margin: 0, color: "#c9a66b" }}>CineMatch could not load</h1>
          <p style={{ maxWidth: "480px", lineHeight: 1.6 }}>Something went wrong while rendering the page. The background video is optional and is not required to use CineMatch.</p>
          <button onClick={() => window.location.reload()} style={{ justifySelf: "center", padding: "12px 18px", border: "1px solid #c9a66b", background: "transparent", color: "#eee9df", cursor: "pointer" }}>Reload page</button>
        </main>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);