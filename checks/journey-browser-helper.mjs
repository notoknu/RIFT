// Older deep-tool regressions exercise the retained advanced layout explicitly.
export async function enableAllCreatorTools(page){
 if(new URL(page.url()).pathname!=='/create')return;
 await page.getByLabel('Show all tools (advanced)',{exact:true}).check();
}
