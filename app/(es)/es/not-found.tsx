import type {Metadata} from "next";
import NotFoundPage from "../../NotFoundPage";

export const metadata:Metadata={title:"Página no encontrada | Text Analysis Tools"};

export default function NotFound(){return <NotFoundPage locale="es"/>;}
