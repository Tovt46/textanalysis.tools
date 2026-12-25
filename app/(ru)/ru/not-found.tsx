import type {Metadata} from "next";
import NotFoundPage from "../../NotFoundPage";

export const metadata:Metadata={title:"Страница не найдена | Text Analysis Tools"};

export default function NotFound(){return <NotFoundPage locale="ru"/>;}
