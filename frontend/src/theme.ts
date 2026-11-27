import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#d4a054" },
    secondary: { main: "#8fbf7f" },
    error: { main: "#e07a5f" },
    success: { main: "#8fbf7f" },
    warning: { main: "#e6c07b" },
    background: { default: "#10140f", paper: "#1a211c" },
    text: { primary: "#f3efe4", secondary: "#c8c2b4" },
    divider: "rgba(243,239,228,0.12)",
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Outfit", "Segoe UI", sans-serif',
    h1: { fontFamily: '"Fraunces", Georgia, serif', fontWeight: 560, letterSpacing: "-0.03em" },
    h2: { fontFamily: '"Fraunces", Georgia, serif', fontWeight: 560, letterSpacing: "-0.03em" },
    h3: { fontFamily: '"Fraunces", Georgia, serif', fontWeight: 560 },
    h4: { fontFamily: '"Fraunces", Georgia, serif', fontWeight: 560 },
    h5: { fontFamily: '"Fraunces", Georgia, serif', fontWeight: 560 },
    button: { fontWeight: 600 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: { height: "100%" },
        body: {
          minHeight: "100%",
          backgroundColor: "#10140f",
          backgroundImage:
            "radial-gradient(900px 420px at 8% -10%, rgba(212,160,84,0.18), transparent 55%), radial-gradient(700px 380px at 100% 0%, rgba(143,191,127,0.08), transparent 45%)",
        },
        "#root": { minHeight: "100%" },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
          border: "1px solid rgba(243,239,228,0.08)",
          boxShadow: "none",
        },
      },
    },
    MuiButton: {
      styleOverrides: { root: { textTransform: "none", borderRadius: 999 } },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
  },
});
