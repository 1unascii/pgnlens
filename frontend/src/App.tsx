import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Navbar from './components/shared/Navbar'
import ReportIndex from './pages/ReportIndex'
import ReportView from './pages/ReportView'
import ReportCreate from './pages/ReportCreate'
import GameView from './pages/GameView'
import GameLobby from './pages/GameLobby'
import Login from './pages/Login'
import Register from './pages/Register'
import ConfirmEmail from './pages/ConfirmEmail'
import Profile from './pages/Profile'
import LiveGameView from './pages/LiveGameView'
import OpeningIndex from './pages/OpeningIndex'
import OpeningView from './pages/OpeningView'
import OpeningNetwork from './pages/OpeningNetwork'
import TutorialIndex from './pages/TutorialIndex'
import TutorialCourse from './pages/TutorialCourse'
import TutorialBoard from './pages/TutorialBoard'
import Credits from './pages/Credits'

function App() {
    return (
        <BrowserRouter>
            <Routes>
            {/*If you ever need a page **without** the navbar (e.g. a fullscreen
              game board), put that route ***outside*** the layout route:  

              <Routes>
                  <Route element={<Layout />}
                      //these pages get the navbar
                  </Route>
                  <Route path="/fullscreen/:id" element={<FullscreenGame />
                      //this page does NOT get the navbar
              </Routes>
            */}
                <Route element={<Navbar />}>
                    <Route path="/" element={<Navigate to="/reports" replace />} />
                    <Route path="/reports" element={<ReportIndex />} />
                    <Route path="/reports/:id" element={<ReportView />} />
                    <Route path="/reports/create" element={<ReportCreate />} />
                    <Route path="/games/:id" element={<GameView />} />
                    <Route path="/play" element={<GameLobby />} />
                    <Route path="/practice" element={<OpeningIndex />} />
                    <Route path="/practice/board/:family/:line" element={<OpeningView />} />
                    <Route path="/practice/position" element={<OpeningView />} />
                    <Route path="/openings/network" element={<OpeningNetwork />} />
                    <Route path="/tutorials" element={<TutorialIndex />} />
                    <Route path="/tutorials/review" element={<TutorialBoard />} />
                    <Route path="/tutorials/:courseId" element={<TutorialCourse />} />
                    <Route path="/tutorials/:courseId/train" element={<TutorialBoard train />} />
                    <Route path="/tutorials/:courseId/:lineId" element={<TutorialBoard />} />
                    <Route path="/credits" element={<Credits />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/confirm-email/:key/" element={<ConfirmEmail />} />
                    <Route path="/profile" element={<Profile />} />
                    <Route path="/play/:gameId" element={<LiveGameView />} />
                </Route>
            </Routes>
        </BrowserRouter>
    )
}

export default App