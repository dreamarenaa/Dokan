export default function DokanLoader({compact=false,label='در حال بارگذاری'}:{compact?:boolean;label?:string}){
 return <div className={'dokan-loader'+(compact?' dokan-loader-compact':' dokan-loader-full')} role="status" aria-label={label} aria-live="polite">
  <span className="dokan-loader-dot" aria-hidden="true"/>
  <span className="dokan-loader-dot" aria-hidden="true"/>
  <span className="dokan-loader-dot" aria-hidden="true"/>
 </div>;
}
