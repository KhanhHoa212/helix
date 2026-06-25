import { Outlet } from 'react-router-dom'

function MainLayout() {
  return (
    <div className="main-layout">
      <header className="main-header">
        <nav>
          <h1>HELIX</h1>
          {/* Navigation will be added here */}
        </nav>
      </header>

      <main className="main-content">
        <Outlet />
      </main>

      <footer className="main-footer">
        <p>&copy; 2026 HELIX — Hope English Learning &amp; Intelligent eXperience</p>
      </footer>
    </div>
  )
}

export default MainLayout
