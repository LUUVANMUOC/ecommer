import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { SocketProvider } from "./contexts/SocketContext";
import { NotificationProvider } from "./contexts/NotificationContext";
import AuthRedirectHandler from "./components/common/AuthRedirectHandler";
import ScrollRestoration from "./components/common/ScrollRestoration";
import useTableLabels from "./hooks/useTableLabels";
import AppRoutes from "./routes/AppRoutes";

function App() {
  // Tự gắn nhãn cột cho các bảng để hiển thị dạng thẻ trên điện thoại
  useTableLabels();

  return (
    <BrowserRouter>
      <ScrollRestoration />
      <AuthRedirectHandler />
      <AuthProvider>
        <SocketProvider>
          <NotificationProvider>
            <AppRoutes />
          </NotificationProvider>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
