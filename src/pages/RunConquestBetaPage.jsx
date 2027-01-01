import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import ultimaLogo from '../assets/images/partners/ultima.webp'
import poshonLogo from '../assets/images/partners/poshon.webp'
import chaseLogo from '../assets/images/partners/chase.webp'
import easternPeaksLogo from '../assets/images/partners/eastern-peaks.webp'
import './RunConquestPage.css'

// `bg` matches each logo's own artwork, in both themes.
const PARTNERS = [
  { name: 'Ultima Lifestyle', logo: ultimaLogo },
  { name: 'Poshon', logo: poshonLogo },
  { name: 'Chase Fitness', logo: chaseLogo, bg: '#0b0b0b' },
  { name: 'Eastern Peaks Tea', logo: easternPeaksLogo },
]

export default function RunConquestBetaPage() {
  return (
    <div className="rc-page">
      <Navbar />
      <header className="rc-hero">
        <div className="rc-inner">
          <h1>Beta Season</h1>
          <p>Season 0 · Completed</p>
        </div>
      </header>
      <main className="rc-inner">
        <h2 className="rc-heading">Season Partners</h2>
        <ul className="rc-grid rc-partners">
          {PARTNERS.map(({ name, logo, bg }) => (
            <li className="rc-card" key={name} style={{ background: bg }}>
              <img src={logo} alt={name} />
            </li>
          ))}
        </ul>
      </main>
      <Footer />
    </div>
  )
}
