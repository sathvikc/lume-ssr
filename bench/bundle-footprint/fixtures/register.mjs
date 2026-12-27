import { use } from 'lume-ssr';
use({name:'explicit-app-plugin',element(tag,props) {
    if (tag==='p') return {props:{...props,'data-probe':'registered'}};
}});
