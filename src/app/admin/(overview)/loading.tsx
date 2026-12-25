export default function AdminDashboardLoading() {
  return (
    <div className="es-admin" data-admin-dashboard>
      <div className="adm-app-shell">
        <aside className="sidebar" aria-hidden="true">
          <div className="brand-row">
            <div className="adm-skel" style={{ width: 148, height: 34 }} />
          </div>
          <div className="adm-skel" style={{ width: "100%", height: 54 }} />
          <div className="nav-group">
            <div className="adm-skel adm-skel-line" style={{ width: 72, marginBottom: 8 }} />
            <div className="adm-skel" style={{ width: "100%", height: 42 }} />
            <div className="adm-skel" style={{ width: "100%", height: 42 }} />
          </div>
          <div className="nav-group">
            <div className="adm-skel adm-skel-line" style={{ width: 84, marginBottom: 8 }} />
            <div className="adm-skel" style={{ width: "100%", height: 42 }} />
            <div className="adm-skel" style={{ width: "100%", height: 42 }} />
          </div>
          <div className="sidebar-spacer" />
          <div className="adm-skel" style={{ width: "100%", height: 124 }} />
          <div className="adm-skel" style={{ width: "100%", height: 44 }} />
        </aside>

        <main className="main">
          <header className="topbar" aria-hidden="true">
            <div className="crumbs">
              <div className="adm-skel adm-skel-line" style={{ width: 140 }} />
            </div>
            <div className="adm-skel" style={{ width: 40, height: 40 }} />
          </header>

          <div
            className="adm-skeleton-content"
            role="status"
            aria-label="Loading admin dashboard"
          >
            <div className="adm-skel adm-skel-line" style={{ width: 240, height: 24, borderRadius: 999 }} />
            <div className="adm-skel adm-skel-title" style={{ marginTop: 16 }} />
            <div className="adm-skel adm-skel-line" style={{ width: 360, marginTop: 10 }} />

            <div className="stats-grid" style={{ marginTop: 30 }}>
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="adm-skel-card">
                  <div className="adm-skel" style={{ width: 38, height: 38 }} />
                  <div className="adm-skel adm-skel-line" style={{ width: "55%", marginTop: 18 }} />
                  <div className="adm-skel" style={{ width: "45%", height: 30, marginTop: 10 }} />
                  <div className="adm-skel adm-skel-line" style={{ width: "70%", marginTop: 12 }} />
                </div>
              ))}
            </div>

            <div className="section-grid">
              <div className="glass panel">
                <div className="adm-skel adm-skel-line" style={{ width: 180, height: 16 }} />
                <div className="adm-skel adm-skel-line" style={{ width: 240, marginTop: 10 }} />
                <div className="adm-skel" style={{ width: "100%", height: 220, marginTop: 24 }} />
              </div>
              <div className="glass panel">
                <div className="adm-skel adm-skel-line" style={{ width: 150, height: 16 }} />
                <div className="adm-skel adm-skel-line" style={{ width: 200, marginTop: 10 }} />
                <div
                  className="adm-skel"
                  style={{ width: 172, height: 172, borderRadius: "50%", margin: "20px auto 0" }}
                />
                <div className="adm-skel adm-skel-line" style={{ width: "100%", marginTop: 20 }} />
                <div className="adm-skel adm-skel-line" style={{ width: "85%", marginTop: 10 }} />
              </div>
            </div>

            <div className="section-grid">
              <div className="glass panel">
                <div className="adm-skel adm-skel-line" style={{ width: 190, height: 16 }} />
                <div className="adm-skel" style={{ width: "100%", height: 62, marginTop: 18 }} />
                <div className="adm-skel" style={{ width: "100%", height: 62, marginTop: 10 }} />
                <div className="adm-skel" style={{ width: "100%", height: 62, marginTop: 10 }} />
              </div>
              <div className="side-stack">
                <div className="glass panel">
                  <div className="adm-skel adm-skel-line" style={{ width: 160, height: 16 }} />
                  <div className="adm-skel" style={{ width: "100%", height: 58, marginTop: 18 }} />
                  <div className="adm-skel" style={{ width: "100%", height: 58, marginTop: 9 }} />
                </div>
                <div className="glass panel">
                  <div className="adm-skel adm-skel-line" style={{ width: 160, height: 16 }} />
                  <div className="adm-skel adm-skel-line" style={{ width: "100%", marginTop: 18 }} />
                  <div className="adm-skel adm-skel-line" style={{ width: "90%", marginTop: 10 }} />
                  <div className="adm-skel adm-skel-line" style={{ width: "80%", marginTop: 10 }} />
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
