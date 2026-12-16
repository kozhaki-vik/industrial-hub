import React from 'react';
export const ClanManagerContext = React.createContext();
export const useClanManager = () => React.useContext(ClanManagerContext);
