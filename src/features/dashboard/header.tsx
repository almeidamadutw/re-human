"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Headphones, Home, LayoutGrid, LogIn, LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/features/brand/brand-mark";
import { formatRequestEvent } from "@/features/requests/types";
import { dashboardTargetAnchor, type DashboardNotice } from "./activity";
import { moduleHref } from "./modules";
import { HubLink } from "./hub-links";
import { supportHref } from "@/lib/support";
import styles from "./dashboard.module.css";

type Panel = "menu" | "notificacoes";

type HeaderProps = {
  homeHref: string;
  preview: boolean;
  supportBeta?: boolean;
  hubHref?: string;
  signOutAction?: () => Promise<void>;
  pendingHref?: string;
  notices?: DashboardNotice[];
  noticesIncomplete?: boolean;
};

export function DashboardHeader({ supportBeta, homeHref, preview, hubHref, signOutAction, pendingHref, notices = [], noticesIncomplete }: HeaderProps) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const notificationRef = useRef<HTMLButtonElement>(null);
  const support = new URL(supportHref);
  const hubSupportHref = hubHref ? new URL(support.pathname + support.search, hubHref).href : undefined;

  useEffect(() => {
    if (!panel) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) {
        setPanel(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanel(null);
        (panel === "menu" ? menuRef : notificationRef).current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [panel]);

  return (
    <header className={styles.header} ref={headerRef}>
      <div className={styles.headerInner}>
        <div className={styles.menuGroup}>
          <button
            aria-label={panel === "menu" ? "Fechar menu" : "Abrir menu"}
            aria-expanded={panel === "menu"}
            aria-controls="dashboard-menu"
            className={styles.headerButton}
            onClick={() => setPanel((current) => current === "menu" ? null : "menu")}
            ref={menuRef}
            type="button"
          >
            {panel === "menu" ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
          {hubHref && <HubLink className={styles.hubLink} href={hubHref}>Voltar ao Hub</HubLink>}
          <nav aria-label="Menu principal" className={styles.menuPanel} hidden={panel !== "menu"} id="dashboard-menu">
            <Link href={homeHref} onClick={() => setPanel(null)}>
              <Home aria-hidden size={17} /> Início
            </Link>
            <Link href={`${homeHref}#areas`} onClick={() => setPanel(null)}>
              <LayoutGrid aria-hidden size={17} /> Áreas do painel
            </Link>
            {!preview && hubSupportHref && <HubLink href={hubSupportHref} hubAction="support" onClick={() => setPanel(null)}>
              <Headphones aria-hidden size={17} /> Abrir chamado no Hub
            </HubLink>}
            {signOutAction && (
              <form action={signOutAction}>
                <button type="submit"><LogOut aria-hidden size={17} /> Sair</button>
              </form>
            )}
            {preview && !supportBeta && (
              <Link href="/" onClick={() => setPanel(null)}>
                <LogIn aria-hidden size={17} /> Voltar para o login
              </Link>
            )}
          </nav>
        </div>

        <Link aria-label="RE-HUMAN, início" className={styles.brand} href={homeHref} onClick={() => setPanel(null)}>
          <BrandMark />
          <span>RE-HUMAN</span>
        </Link>

        <div className={styles.notificationGroup}>
          <button
            aria-label="Notificações"
            aria-expanded={panel === "notificacoes"}
            aria-controls="dashboard-notificacoes"
            className={styles.headerButton}
            onClick={() => setPanel((current) => current === "notificacoes" ? null : "notificacoes")}
            ref={notificationRef}
            type="button"
          >
            <Bell size={20} aria-hidden />
            <span className={styles.notificationLabel}>Notificações</span>
            {notices.length > 0 && <span className={styles.noticeCount} aria-hidden="true">{notices.length}</span>}
          </button>
          <section aria-label="Notificações" className={styles.notificationPanel} hidden={panel !== "notificacoes"} id="dashboard-notificacoes">
            <h2>Notificações</h2>
            {noticesIncomplete && <p role="status">Alguns avisos estão indisponíveis. Atualize a página para tentar novamente.</p>}
            {notices.length > 0 && (
              <ul className={styles.noticeList}>
                {notices.map((notice) => (
                  <li key={notice.id}>
                    <Link
                      className={styles.noticeLink}
                      href={`${moduleHref(notice.module, "colaborador", preview)}${dashboardTargetAnchor(notice.module, notice.itemId)}`}
                      prefetch={false}
                      onClick={() => setPanel(null)}
                    >
                      <strong>{notice.title}</strong>
                      <span>{notice.detail}</span>
                      {notice.note && <span>{notice.note}</span>}
                      <time dateTime={notice.at}>{formatRequestEvent(notice.at)}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {pendingHref && <Link className={styles.noticeLink} href={pendingHref} onClick={() => setPanel(null)}>Ver pendências das unidades</Link>}
            {notices.length === 0 && !noticesIncomplete && !pendingHref && (
              <p>{preview ? "Nenhum aviso nesta demonstração." : "Nenhum aviso recebido."}</p>
            )}
          </section>
        </div>
      </div>
    </header>
  );
}
