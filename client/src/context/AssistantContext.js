import { createContext, useContext, useEffect, useState } from 'react';

const AssistantContext = createContext({ context: {}, setContext: () => {} });

export const AssistantProvider = ({ children }) => {
  const [context, setContext] = useState({});
  return (
    <AssistantContext.Provider value={{ context, setContext }}>
      {children}
    </AssistantContext.Provider>
  );
};

export const useAssistant = () => useContext(AssistantContext);

/** Shares the resume (and optional job description) the user is working on with the AI chatbox. */
export const useAssistantContext = (resume, jobDescription) => {
  const { setContext } = useAssistant();
  useEffect(() => {
    setContext({ resume: resume || null, jobDescription: jobDescription || '' });
  }, [resume, jobDescription, setContext]);
  useEffect(() => () => setContext({}), [setContext]);
};
