import { Outlet } from 'react-router-dom'

function DashboardLayout() {
  return (
    <div className="dashboard-layout">
      <aside className="dashboard-sidebar">
        {/* Sidebar navigation will be added here */}
      </aside>

      <div className="dashboard-main">
        <Outlet />
      </div>
    </div>
  )
}

export default DashboardLayout
