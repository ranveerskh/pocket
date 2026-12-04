import {useEffect, useState} from 'react';
import {referenceFileURL, type Character} from './reference-model';
import type {ReferenceCopy} from './reference-copies';
export default function ReferenceMedia({character, copy}: {character?: Character; copy?: ReferenceCopy}) {
  const [urls, setURLs] = useState<{image?: string; audio?: string}>({});
  useEffect(() => {
    const image = copy?.image ? URL.createObjectURL(copy.image) : undefined;
    const audio = copy?.audio ? URL.createObjectURL(copy.audio) : undefined;
    setURLs({image, audio});
    return () => { if (image) URL.revokeObjectURL(image); if (audio) URL.revokeObjectURL(audio); };
  }, [copy?.image, copy?.audio]);
  const name = character?.name || copy?.name || 'Saved character';
  const image = copy?.image ? urls.image : character?.image ? referenceFileURL(character.base, character.image) : undefined;
  const audio = copy?.audio ? urls.audio : character?.audio ? referenceFileURL(character.base, character.audio) : undefined;
  return <>{(copy?.image || character?.image) && <img loading="lazy" src={image} alt={name + ' reference'}/>}{(copy?.audio || character?.audio) && <audio controls preload="none" src={audio} aria-label={name + ' voice sample'}/>}</>;
}
