// חיבור המקלדת, משותף לכל מסכי הטיסה. מחזיר פונקציה שמנתקת הכול.
// כשהחלון מאבד פוקוס הדפדפן לא מודיע על שחרור המקש, ולכן clear משחרר את כולם
export function bindKeys(down, up, clear) {
  const on = [['keydown', down], ['keyup', up], ['blur', clear]]; for (const [t, f] of on) addEventListener(t, f);
  return () => { for (const [t, f] of on) removeEventListener(t, f); };
}
