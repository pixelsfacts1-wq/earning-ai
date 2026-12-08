/** Shared by the client ViewTabs and server pages (Spend), so no client-only exports are needed. */
export type IntegrationsView = "integrations" | "spend";
export const VIEW_PANEL_ID = "integrations-panel";
export const viewTabId = (v: IntegrationsView) => `integrations-tab-${v}`;
