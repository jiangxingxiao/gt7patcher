/* SPDX-License-Identifier: GPL-3.0-only */
(() => {
    'use strict';
    const el=id=>document.getElementById(id), manifest=JSON.parse(el('clean-manifest').textContent);
    manifest.files=manifest.files.filter(spec=>!spec.unchanged).sort((a,b)=>Number(b.required)-Number(a.required));
    const rows=new Map();let worker=null,url=null,files=[],working=false,missingRequired=0;
    const requirement=spec=>spec.required?'必需':spec.unchanged?'可选 · 无需修改':'可选';
    const feedback=text=>{el('clean-feedback').textContent=text;el('clean-feedback').hidden=!text};
    // All supported basenames are unique. Output paths always come from the manifest.
    const byName=new Map(manifest.files.map(spec=>[spec.path.split('/').pop(),spec.path]));
    function pathFor(file){return byName.get(file.name)}
    function setWorking(value){working=value;el('clean-input').disabled=value;el('clean-choose').disabled=value;el('clean-clear').disabled=value||!files.length;el('clean-drop').setAttribute('aria-busy',String(value))}
    for(const spec of manifest.files){
        const row=document.createElement('tr'),mark=document.createElement('td'),name=document.createElement('td'),note=document.createElement('td');
        mark.textContent=spec.required?'X':'—';mark.className=spec.required?'clean-mark clean-missing':'clean-mark';mark.setAttribute('aria-label',spec.required?'必需，未扫描':'可选，未扫描');
        name.textContent=spec.path;note.textContent=requirement(spec);row.append(mark,name,note);el('clean-files').append(row);rows.set(spec.path,{mark,note,required:spec.required,unchanged:spec.unchanged});
    }
    function reset(){if(worker)worker.terminate();worker=null;missingRequired=0;if(url)URL.revokeObjectURL(url);url=null;el('clean-download').hidden=true;el('clean-download').removeAttribute('href');el('clean-convert').disabled=true;for(const row of rows.values()){row.mark.textContent=row.required?'X':'—';row.note.textContent=requirement(row);row.mark.className=row.required?'clean-mark clean-missing':'clean-mark';row.mark.setAttribute('aria-label',row.required?'必需，未扫描':'可选，未扫描')}}
    if(!window.Worker||!window.Blob){el('clean-input').disabled=true;el('clean-choose').disabled=true;feedback('请在支持文件选择和 Web Workers 的电脑浏览器中打开此页面。');return}
    function addFiles(incoming){
        if(working){feedback('请等待当前校验完成。');return}
        const relevant=Array.from(incoming).filter(file=>pathFor(file));
        if(!relevant.length){feedback('未找到匹配的游戏文件。');return}
        const replacements=new Set(relevant.map(pathFor));
        files=files.filter(file=>!replacements.has(pathFor(file))).concat(relevant);
        if(url)URL.revokeObjectURL(url);url=null;el('clean-download').hidden=true;el('clean-download').removeAttribute('href');el('clean-convert').disabled=true;
        for(const path of replacements){const row=rows.get(path);row.mark.textContent='…';row.mark.className='clean-mark';row.note.textContent='校验中…'}
        if(!worker){
        const script=URL.createObjectURL(new Blob([el('clean-worker').textContent],{type:'text/javascript'}));
        try{worker=new Worker(script)}catch(error){URL.revokeObjectURL(script);feedback('无法启动转换器：'+error.message);return}URL.revokeObjectURL(script);
        worker.onerror=()=>{reset();files=[];setWorking(false);feedback('转换器已停止，请重新添加文件。')};
        worker.onmessage=({data})=>{
            if(data.type==='progress')feedback(data.text);
            if(data.type==='row'){const row=rows.get(data.row.path),valid=['clean','old'].includes(data.row.kind);row.mark.textContent=data.row.present?'✓':row.required?'X':'—';row.mark.className='clean-mark '+(valid?'clean-ok':data.row.kind==='unsupported'?'warning':row.required?'clean-missing':'');row.mark.setAttribute('aria-label',data.row.present?'已找到文件':'缺少文件');row.note.textContent=requirement(row)+' · '+data.row.label}
            if(data.type==='scanned'){missingRequired=data.missingRequired||0;setWorking(false);el('clean-convert').disabled=!data.ready;feedback(data.ready?(missingRequired?`缺少 ${missingRequired} 个必需文件，仍可还原已找到的文件。`:'已就绪，可以开始还原。'):'请添加受支持的旧版离线补丁文件，或替换不支持的文件。')}
            if(data.type==='complete'){url=URL.createObjectURL(data.blob);el('clean-download').href=url;el('clean-download').hidden=false;setWorking(false);feedback('干净文件已生成，可以下载 ZIP。')}
            if(data.type==='error'){feedback(data.text);setWorking(false);el('clean-convert').disabled=true;el('clean-download').hidden=true}
        };
        }
        setWorking(true);feedback('正在校验新文件…');worker.postMessage({type:'add',files:relevant,manifest});
    }
    el('clean-choose').onclick=()=>el('clean-input').click();
    el('clean-input').addEventListener('change',()=>{addFiles(el('clean-input').files);el('clean-input').value=''});
    el('clean-clear').onclick=()=>{if(working)return;files=[];reset();setWorking(false);el('clean-input').value='';feedback('')};
    let dragDepth=0;
    for(const name of ['dragenter','dragover','dragleave','drop'])el('clean-drop').addEventListener(name,event=>{
        event.preventDefault();event.stopPropagation();
        if(name==='dragenter')dragDepth++;
        if(name==='dragleave')dragDepth=Math.max(0,dragDepth-1);
        if(name==='dragover'&&event.dataTransfer)event.dataTransfer.dropEffect=working?'none':'copy';
        if(name==='drop'){dragDepth=0;addFiles(event.dataTransfer?.files||[])}
        el('clean-drop').classList.toggle('clean-dragging',dragDepth>0);
    });
    el('clean-convert').onclick=()=>{if(!worker||working)return;if(missingRequired&&!confirm(`缺少 ${missingRequired} 个必需文件，生成的 ZIP 将仅包含已找到的文件。确定继续吗？`))return;el('clean-convert').disabled=true;setWorking(true);el('clean-download').hidden=true;feedback('正在生成干净文件…');worker.postMessage({type:'convert'})};
    window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url);if(worker)worker.terminate()});
})();
