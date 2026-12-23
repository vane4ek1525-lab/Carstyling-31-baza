import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import Home from "./pages/Home";
import SecurityGate from "./components/SecurityGate";
import "./index.css";

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="access-screen">
        <div className="access-card">
          <strong>Что-то пошло не так</strong>
          <span>Данные не потеряны, они хранятся на устройстве.</span>
          <button className="primary-btn" onClick={() => window.location.reload()}>Перезагрузить</button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <Boundary>
    <SecurityGate>
      <Home />
    </SecurityGate>
  </Boundary>
);

// Офлайн-режим: сервис-воркер кэширует приложение
if ("serviceWorker" in navigator && import.meta.env.PROD && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => undefined);
  });
}
