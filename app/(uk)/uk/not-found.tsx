import type {Metadata} from "next";
import NotFoundPage from "../../NotFoundPage";

export const metadata:Metadata={title:"Сторінку не знайдено | Text Analysis Tools"};

export default function NotFound(){return <NotFoundPage locale="uk"/>;}
