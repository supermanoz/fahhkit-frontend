import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import runConquestLogo from '../assets/ui/brand/run_conquest_logo-ui.webp'
import './RunConquestPage.css'

export default function RunConquestPage() {
  return (
    <div className="rc-page">
      <Navbar />
      <header className="rc-hero">
        <div className="rc-inner">
          <h1>
            <img
              src={runConquestLogo}
              alt="Run Conquest"
              width="720"
              height="400"
            />
          </h1>
          <p>Location-based running game. Run your city, claim your ground.</p>
        </div>
      </header>
      <main className="rc-inner rc-grid">
        <section className="rc-card rc-card-live">
          <span className="rc-status">Live now</span>
          <h2>Season 1</h2>
        </section>
        <Link to="/run-conquest/beta" className="rc-card">
          <span className="rc-status">Completed</span>
          <h2>Beta Season (Season 0)</h2>
        </Link>
      </main>
      <Footer />
    </div>
  )
}
