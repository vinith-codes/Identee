// Is IDENTEE Wall open to customers? Admin → Settings → General → "IDENTEE Wall is open". Off (also before the setting
// exists): its menu links are hidden and its pages say "coming soon" — except for the team ("Test as a customer"),
// who can fill and try it first; the server lets the same people in (server/controllers/wallController.js wallGate).
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchPublicSettings } from "../redux/slices/publicSettingsSlice";

const teamLogin = () => {
  try {
    const u = JSON.parse(localStorage.getItem("userInfo") || "null");
    return !!(u && u.token && u.isAdmin);
  } catch {
    return false;
  }
};

/** @returns {{ open: boolean, known: boolean, team: boolean }} open: show the Wall; known: the settings have loaded; team: let in while closed */
export function useWallOpen() {
  const dispatch = useDispatch();
  const { values = {}, isLoaded } = useSelector((s) => s.publicSettings);
  useEffect(() => {
    if (!isLoaded) dispatch(fetchPublicSettings());
  }, [dispatch, isLoaded]);
  const on = values["general.wallOpen"] === true;
  const team = !on && teamLogin();
  return { open: on || team, known: isLoaded, team };
}
