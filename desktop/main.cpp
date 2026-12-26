// Win32 x64 host for the offline optical exhibit. No local server or browser tab.
// All navigation is restricted to the one bundled document. Only native
// dialogs choose output paths, including for bounded experiment JSON.
#define NOMINMAX
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#include <windows.h>
#include <windowsx.h>
#include <commdlg.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <dwmapi.h>
#include <WebView2.h>
#include <string>
#include <vector>
#include <utility>
#include <cwchar>
#include <cstring>
#include <algorithm>

namespace {
constexpr wchar_t title[]=L"Reticle  ·  分划";
constexpr wchar_t origin[]=L"https://reticle.invalid/";
constexpr UINT Save=WM_APP+1, Fullscreen=WM_APP+2, Fault=WM_APP+3, ChoosePath=WM_APP+4, ExportBench=WM_APP+5;
constexpr UINT_PTR StartupTimer=81;
HWND frame=nullptr;
HINSTANCE instance=nullptr;
ICoreWebView2Environment* environment=nullptr;
ICoreWebView2Controller* controller=nullptr;
ICoreWebView2* view=nullptr;
WINDOWPLACEMENT placement{sizeof(WINDOWPLACEMENT)};
LONG_PTR style=0;
bool full=false, saving=false, ready=false;
HBRUSH brush=nullptr;
std::wstring store;
HRESULT failure=E_FAIL;

struct Bytes {const BYTE* ptr; DWORD size;};
Bytes resource(int id){
    auto info=FindResourceW(instance,MAKEINTRESOURCEW(id),RT_RCDATA);
    return info ? Bytes{static_cast<const BYTE*>(LockResource(LoadResource(instance,info))),
                        SizeofResource(instance,info)} : Bytes{nullptr,0};
}
bool folder(const std::wstring& path){
    if(CreateDirectoryW(path.c_str(),nullptr))return true;
    const auto attr=GetFileAttributesW(path.c_str());
    return attr!=INVALID_FILE_ATTRIBUTES && (attr & FILE_ATTRIBUTE_DIRECTORY) &&
           !(attr & FILE_ATTRIBUTE_REPARSE_POINT);
}
struct File {
    HANDLE h;
    ~File(){ if(h!=INVALID_HANDLE_VALUE)CloseHandle(h); }
    explicit operator bool()const{return h!=INVALID_HANDLE_VALUE;}
};
// Keep an exclusive read handle until LoadLibraryEx has finished. Never
// search the working directory or replace a pre-existing, mismatched DLL.
HMODULE loader(){
    PWSTR local=nullptr;
    if(FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData,0,nullptr,&local)))return nullptr;
    store=std::wstring(local)+L"\\Reticle";
    CoTaskMemFree(local);
    const auto runtime=store+L"\\Loader-1.0.4402.50";
    if(!folder(store)||!folder(runtime))return nullptr;
    const auto file=runtime+L"\\WebView2Loader.dll";
    const auto dll=resource(202);
    if(!dll.ptr||!dll.size)return nullptr;
    if(GetFileAttributesW(file.c_str())==INVALID_FILE_ATTRIBUTES){
        // A partial write is never loaded. Two simultaneous launches can
        // race to publish identical, versioned support files.
        const auto temp=file+L"."+std::to_wstring(GetCurrentProcessId())+L".part";
        bool copied=false;
        {
            File out{CreateFileW(temp.c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,
                                FILE_ATTRIBUTE_NORMAL,nullptr)};
            if(!out)return nullptr;
            DWORD count=0;
            copied=WriteFile(out.h,dll.ptr,dll.size,&count,nullptr)&&count==dll.size;
        }
        if(!copied||!MoveFileExW(temp.c_str(),file.c_str(),MOVEFILE_WRITE_THROUGH)){
            // Only our just-created temporary file is eligible for cleanup.
            DeleteFileW(temp.c_str());
            if(!copied)return nullptr;
        }
    }
    File in{CreateFileW(file.c_str(),GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,
                       FILE_ATTRIBUTE_NORMAL|FILE_FLAG_OPEN_REPARSE_POINT,nullptr)};
    LARGE_INTEGER size{};
    if(!in||!GetFileSizeEx(in.h,&size)||size.QuadPart!=dll.size)return nullptr;
    std::vector<BYTE> data(dll.size);
    DWORD count=0;
    if(!ReadFile(in.h,data.data(),dll.size,&count,nullptr)||count!=dll.size||
       std::memcmp(data.data(),dll.ptr,dll.size)!=0)return nullptr;
    return LoadLibraryExW(file.c_str(),nullptr,LOAD_LIBRARY_SEARCH_SYSTEM32|LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR);
}

template<typename IFace, const IID& Id, typename... Args>
class Event final : public IFace {
    LONG refs=1;
    using Fn=HRESULT(*)(Args...);
    Fn run;
public:
    explicit Event(Fn fn):run(fn){}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid,void** out) override {
        if(!out)return E_POINTER;
        *out=nullptr;
        if(iid==IID_IUnknown||iid==Id){ *out=static_cast<IFace*>(this);AddRef();return S_OK; }
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
    ULONG STDMETHODCALLTYPE Release() override {
        const ULONG left=InterlockedDecrement(&refs);
        if(!left)delete this;
        return left;
    }
    HRESULT STDMETHODCALLTYPE Invoke(Args... a) override {
        try{return run(a...);}catch(...){return E_FAIL;}
    }
};
template<typename T,const IID& Id,typename Reg,typename... Args>
HRESULT on(Reg reg,HRESULT(*fn)(Args...)){
    auto* h=new Event<T,Id,Args...>(fn);
    HRESULT hr=reg(h);
    h->Release();
    return hr;
}
template<typename T>void release(T*& p){if(p){p->Release();p=nullptr;}}
HRESULT fail(HRESULT hr){
    failure=hr;
    if(frame)PostMessageW(frame,Fault,0,0);
    return S_OK;
}
void resize(){
    if(!frame||!controller)return;
    const bool visible=!IsIconic(frame);
    controller->put_IsVisible(visible?TRUE:FALSE);
    if(!visible)return;
    RECT client{};
    GetClientRect(frame,&client);
    controller->put_Bounds(client);
}
void toggleFull(){
    if(!frame)return;
    if(!full){
        style=GetWindowLongPtrW(frame,GWL_STYLE);
        GetWindowPlacement(frame,&placement);
        MONITORINFO mi{sizeof(mi)};
        GetMonitorInfoW(MonitorFromWindow(frame,MONITOR_DEFAULTTONEAREST),&mi);
        full=true;
        SetWindowLongPtrW(frame,GWL_STYLE,style & ~WS_OVERLAPPEDWINDOW);
        const RECT& b=mi.rcMonitor;
        SetWindowPos(frame,HWND_TOP,b.left,b.top,b.right-b.left,b.bottom-b.top,SWP_FRAMECHANGED|SWP_NOOWNERZORDER);
    }else{
        full=false;
        SetWindowLongPtrW(frame,GWL_STYLE,style);
        SetWindowPlacement(frame,&placement);
        SetWindowPos(frame,nullptr,0,0,0,0,SWP_FRAMECHANGED|SWP_NOZORDER|SWP_NOSIZE|SWP_NOMOVE);
    }
    resize();
    if(view)view->PostWebMessageAsString(full?L"fullscreen":L"windowed");
}

IStream* picture=nullptr;
HRESULT saveFinished(HRESULT result){
    saving=false;
    auto* stream=picture;
    picture=nullptr;
    if(!frame||!view||!stream){ release(stream);return S_OK; }
    STATSTG st{};
    HGLOBAL handle=nullptr;
    if(FAILED(result)||FAILED(stream->Stat(&st,STATFLAG_NONAME))||
       st.cbSize.QuadPart<8||st.cbSize.QuadPart>256ull*1024*1024||
       FAILED(GetHGlobalFromStream(stream,&handle))){
        release(stream);
        view->PostWebMessageAsString(L"failed");
        return S_OK;
    }
    SYSTEMTIME t{};
    GetLocalTime(&t);
    wchar_t path[32768]{};
    swprintf_s(path,L"Reticle-%04u%02u%02u-%02u%02u%02u.png",
        t.wYear,t.wMonth,t.wDay,t.wHour,t.wMinute,t.wSecond);
    OPENFILENAMEW dlg{sizeof(dlg)};
    dlg.hwndOwner=frame;
    dlg.lpstrTitle=L"保存当前画面";
    dlg.lpstrFile=path;
    dlg.nMaxFile=32768;
    dlg.lpstrFilter=L"PNG 图像 (*.png)\0*.png\0\0";
    dlg.lpstrDefExt=L"png";
    dlg.Flags=OFN_OVERWRITEPROMPT|OFN_PATHMUSTEXIST|OFN_NOCHANGEDIR|OFN_EXPLORER|OFN_DONTADDTORECENT;
    bool ok=false;
    if(GetSaveFileNameW(&dlg)){
        const void* bytes=GlobalLock(handle);
        if(bytes){
            if(_wcsicmp(PathFindExtensionW(path),L".png")==0){
                File file{CreateFileW(path,GENERIC_WRITE,0,nullptr,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr)};
                DWORD wrote=0;
                ok=file&&WriteFile(file.h,bytes,st.cbSize.LowPart,&wrote,nullptr)&&wrote==st.cbSize.LowPart;
            }
            GlobalUnlock(handle);
        }
        if(view)view->PostWebMessageAsString(ok?L"saved":L"failed");
    }
    release(stream);
    return S_OK;
}
void takePicture(){
    if(!view||!ready||saving)return;
    saving=true;
    if(FAILED(CreateStreamOnHGlobal(nullptr,TRUE,&picture))){saveFinished(E_FAIL);return;}
    HRESULT hr=on<ICoreWebView2CapturePreviewCompletedHandler,IID_ICoreWebView2CapturePreviewCompletedHandler>(
        [](auto* h){return view->CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,picture,h);},
        +[](HRESULT hr){if(frame)PostMessageW(frame,ChoosePath,static_cast<WPARAM>(hr),0);return S_OK;});
    if(FAILED(hr))saveFinished(hr);
}

std::string pendingExperiment;
void queueExperiment(LPCWSTR payload){
    if(!view||!ready||saving||!pendingExperiment.empty())return;
    constexpr size_t cap=64*1024;
    const size_t length=wcsnlen(payload,cap+1);
    if(length<2||length>cap||payload[0]!=L'{'||payload[length-1]!=L'}'){
        view->PostWebMessageAsString(L"bench-failed");
        return;
    }
    const int size=WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,payload,
        static_cast<int>(length),nullptr,0,nullptr,nullptr);
    if(size<=0||size>static_cast<int>(cap)){
        view->PostWebMessageAsString(L"bench-failed");
        return;
    }
    pendingExperiment.resize(size);
    if(WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,payload,static_cast<int>(length),
         pendingExperiment.data(),size,nullptr,nullptr)!=size || !PostMessageW(frame,ExportBench,0,0)){
        pendingExperiment.clear();
        view->PostWebMessageAsString(L"bench-failed");
    }
}
void exportExperiment(){
    std::string json;
    json.swap(pendingExperiment);
    if(!view||!frame||json.empty()||saving)return;
    saving=true;
    SYSTEMTIME t{};
    GetLocalTime(&t);
    wchar_t path[32768]{};
    swprintf_s(path,L"Reticle-Bench-%04u%02u%02u-%02u%02u%02u.json",
        t.wYear,t.wMonth,t.wDay,t.wHour,t.wMinute,t.wSecond);
    OPENFILENAMEW dlg{sizeof(dlg)};
    dlg.hwndOwner=frame;
    dlg.lpstrTitle=L"导出实验快照";
    dlg.lpstrFile=path;
    dlg.nMaxFile=32768;
    dlg.lpstrFilter=L"Reticle 实验快照 (*.json)\0*.json\0\0";
    dlg.lpstrDefExt=L"json";
    dlg.Flags=OFN_OVERWRITEPROMPT|OFN_PATHMUSTEXIST|OFN_NOCHANGEDIR|OFN_EXPLORER|OFN_DONTADDTORECENT;
    if(GetSaveFileNameW(&dlg)){
        bool ok=false;
        if(!_wcsicmp(PathFindExtensionW(path),L".json")){
            File file{CreateFileW(path,GENERIC_WRITE,0,nullptr,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,nullptr)};
            DWORD wrote=0;
            ok=file&&WriteFile(file.h,json.data(),static_cast<DWORD>(json.size()),&wrote,nullptr)&&wrote==json.size();
        }
        if(view)view->PostWebMessageAsString(ok?L"bench-saved":L"bench-failed");
    }else if(CommDlgExtendedError()&&view)view->PostWebMessageAsString(L"bench-failed");
    saving=false;
}

bool trusted(LPCWSTR url){ return url && wcscmp(url,origin)==0; }
HRESULT navigation(ICoreWebView2*,ICoreWebView2NavigationStartingEventArgs* args){
    LPWSTR url=nullptr;
    const bool allowed=SUCCEEDED(args->get_Uri(&url))&&trusted(url);
    CoTaskMemFree(url);
    return args->put_Cancel(!allowed);
}
HRESULT denyPopup(ICoreWebView2*,ICoreWebView2NewWindowRequestedEventArgs* args){
    return args->put_Handled(TRUE);
}
HRESULT denyPermission(ICoreWebView2*,ICoreWebView2PermissionRequestedEventArgs* args){
    return args->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
}
HRESULT request(ICoreWebView2*,ICoreWebView2WebResourceRequestedEventArgs* args){
    if(!environment)return E_ABORT;
    ICoreWebView2WebResourceRequest* req=nullptr;
    LPWSTR url=nullptr;
    const bool allowed=SUCCEEDED(args->get_Request(&req))&&req&&SUCCEEDED(req->get_Uri(&url))&&trusted(url);
    CoTaskMemFree(url);
    release(req);
    ICoreWebView2WebResourceResponse* res=nullptr;
    HRESULT hr=E_FAIL;
    if(allowed){
        const auto bundle=resource(201);
        if(!bundle.ptr||!bundle.size)return fail(E_UNEXPECTED);
        IStream* stream=SHCreateMemStream(bundle.ptr,bundle.size);
        if(!stream)return fail(E_OUTOFMEMORY);
        hr=environment->CreateWebResourceResponse(stream,200,L"OK",
            L"Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\n"
            L"X-Content-Type-Options: nosniff\r\n"
            L"Content-Security-Policy: default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
            L"img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'\r\n",
            &res);
        stream->Release();
    }else{
        hr=environment->CreateWebResourceResponse(nullptr,403,L"Forbidden",L"Content-Length: 0\r\n",&res);
    }
    if(SUCCEEDED(hr))hr=args->put_Response(res);
    release(res);
    if(FAILED(hr))return fail(hr);
    return S_OK;
}
HRESULT message(ICoreWebView2*,ICoreWebView2WebMessageReceivedEventArgs* args){
    LPWSTR url=nullptr,text=nullptr;
    if(frame&&SUCCEEDED(args->get_Source(&url))&&trusted(url)&&
       SUCCEEDED(args->TryGetWebMessageAsString(&text))&&text){
        if(!wcscmp(text,L"save"))PostMessageW(frame,Save,0,0);
        else if(!wcscmp(text,L"full"))PostMessageW(frame,Fullscreen,0,0);
        else if(!wcsncmp(text,L"bench-save:",11))queueExperiment(text+11);
    }
    CoTaskMemFree(url);
    CoTaskMemFree(text);
    return S_OK;
}
HRESULT loaded(ICoreWebView2*,ICoreWebView2NavigationCompletedEventArgs* args){
    BOOL success=FALSE;
    if(SUCCEEDED(args->get_IsSuccess(&success))&&success){
        if(frame)KillTimer(frame,StartupTimer);
        ready=true;
    }else if(!ready)return fail(E_FAIL);
    return S_OK;
}
HRESULT keyboard(ICoreWebView2Controller*,ICoreWebView2AcceleratorKeyPressedEventArgs* args){
    COREWEBVIEW2_KEY_EVENT_KIND kind{};
    UINT key=0;
    COREWEBVIEW2_PHYSICAL_KEY_STATUS status{};
    args->get_KeyEventKind(&kind);
    args->get_VirtualKey(&key);
    args->get_PhysicalKeyStatus(&status);
    if(kind!=COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN||!frame)return S_OK;
    bool ctrl=GetKeyState(VK_CONTROL)&0x8000;
    if(key==VK_F11||(ctrl&&key=='S')){
        args->put_Handled(TRUE);
        if(!status.WasKeyDown)PostMessageW(frame,key==VK_F11?Fullscreen:Save,0,0);
    }
    return S_OK;
}
HRESULT gotView(HRESULT hr,ICoreWebView2Controller* c){
    if(!frame)return S_OK;
    if(FAILED(hr)||!c)return fail(hr);
    controller=c;
    c->AddRef();
    hr=c->get_CoreWebView2(&view);
    if(FAILED(hr)||!view)return fail(hr);
    ICoreWebView2Controller2* c2=nullptr;
    if(SUCCEEDED(c->QueryInterface(IID_ICoreWebView2Controller2,reinterpret_cast<void**>(&c2)))){
        c2->put_DefaultBackgroundColor({255,11,13,16});
        c2->Release();
    }
    ICoreWebView2Settings* settings=nullptr;
    if(SUCCEEDED(view->get_Settings(&settings))&&settings){
        settings->put_AreDefaultContextMenusEnabled(FALSE);
        settings->put_IsStatusBarEnabled(FALSE);
        settings->put_AreDevToolsEnabled(FALSE);
        settings->put_AreDefaultScriptDialogsEnabled(FALSE);
        settings->put_IsZoomControlEnabled(FALSE);
        settings->put_AreHostObjectsAllowed(FALSE);
        settings->put_IsWebMessageEnabled(TRUE);
        ICoreWebView2Settings3* extra=nullptr;
        if(SUCCEEDED(settings->QueryInterface(IID_ICoreWebView2Settings3,reinterpret_cast<void**>(&extra)))){
            extra->put_AreBrowserAcceleratorKeysEnabled(FALSE);
            extra->Release();
        }
        settings->Release();
    }
    EventRegistrationToken token{};
#define BIND(which, name, handler, fn) \
    hr=on<handler,IID_##handler>([&](auto* f){return which->add_##name(f,&token);},fn); \
    if(FAILED(hr))return fail(hr)
    BIND(view,NavigationStarting,ICoreWebView2NavigationStartingEventHandler,navigation);
    BIND(view,NavigationCompleted,ICoreWebView2NavigationCompletedEventHandler,loaded);
    BIND(view,NewWindowRequested,ICoreWebView2NewWindowRequestedEventHandler,denyPopup);
    BIND(view,PermissionRequested,ICoreWebView2PermissionRequestedEventHandler,denyPermission);
    BIND(view,WebResourceRequested,ICoreWebView2WebResourceRequestedEventHandler,request);
    BIND(view,WebMessageReceived,ICoreWebView2WebMessageReceivedEventHandler,message);
    BIND(controller,AcceleratorKeyPressed,ICoreWebView2AcceleratorKeyPressedEventHandler,keyboard);
#undef BIND
    hr=view->AddWebResourceRequestedFilter(L"*",COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    if(FAILED(hr))return fail(hr);
    resize();
    if(GetForegroundWindow()==frame)controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    hr=view->Navigate(origin);
    return FAILED(hr)?fail(hr):S_OK;
}
HRESULT gotEnvironment(HRESULT hr,ICoreWebView2Environment* env){
    if(!frame)return S_OK;
    if(FAILED(hr)||!env)return fail(hr);
    environment=env;
    env->AddRef();
    hr=on<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,
          IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
       [](auto* h){return environment->CreateCoreWebView2Controller(frame,h);},gotView);
    return FAILED(hr)?fail(hr):S_OK;
}

LRESULT CALLBACK proc(HWND h,UINT msg,WPARAM wp,LPARAM lp){
    switch(msg){
    case WM_ERASEBKGND:{RECT rc{}; GetClientRect(h,&rc);FillRect((HDC)wp,&rc,brush);return 1;}
    case WM_PAINT:{
        PAINTSTRUCT ps{};
        HDC dc=BeginPaint(h,&ps);
        RECT area{};
        GetClientRect(h,&area);
        FillRect(dc,&area,brush);
        if(!ready){
            SetBkMode(dc,TRANSPARENT);
            SetTextColor(dc,RGB(224,193,147));
            const auto font=CreateFontW(-MulDiv(19,GetDpiForWindow(h),96),0,0,0,FW_MEDIUM,0,0,0,
                DEFAULT_CHARSET,0,0,CLEARTYPE_QUALITY,0,L"Segoe UI");
            auto old=SelectObject(dc,font);
            DrawTextW(dc,L"Reticle",-1,&area,DT_SINGLELINE|DT_CENTER|DT_VCENTER);
            SelectObject(dc,old);DeleteObject(font);
        }
        EndPaint(h,&ps);return 0;
    }
    case WM_SIZE:resize();return 0;
    case WM_MOVE:if(controller)controller->NotifyParentWindowPositionChanged();return 0;
    case WM_DPICHANGED:{
        if(!full){
            auto p=reinterpret_cast<const RECT*>(lp);
            SetWindowPos(h,nullptr,p->left,p->top,p->right-p->left,p->bottom-p->top,SWP_NOZORDER|SWP_NOACTIVATE);
        }
        resize();return 0;
    }
    case WM_GETMINMAXINFO:{
        auto* info=reinterpret_cast<MINMAXINFO*>(lp);
        const auto dpi=GetDpiForWindow(h);
        info->ptMinTrackSize={MulDiv(800,dpi,96),MulDiv(574,dpi,96)};
        return 0;
    }
    case WM_SETFOCUS:if(controller)controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);return 0;
    case WM_KEYDOWN:
        if(wp==VK_F11 && !(lp&(1u<<30))){toggleFull();return 0;}
        break;
    case Fullscreen:toggleFull();return 0;
    case Save:takePicture();return 0;
    case ExportBench:exportExperiment();return 0;
    case ChoosePath:saveFinished(static_cast<HRESULT>(wp));return 0;
    case WM_TIMER:
        if(wp==StartupTimer&&!ready)return fail(HRESULT_FROM_WIN32(ERROR_TIMEOUT));
        break;
    case Fault:{
        KillTimer(h,StartupTimer);
        wchar_t reason[384]{};
        swprintf_s(reason,L"无法启动光学展台（0x%08X）。\n请检查 Microsoft Edge WebView2 运行时、显卡驱动及用户文件夹写入权限。"
                       L"\n\nWebView2 官方下载地址\nhttps://developer.microsoft.com/microsoft-edge/webview2/",static_cast<unsigned>(failure));
        if(IsWindowVisible(h))MessageBoxW(h,reason,title,MB_ICONERROR|MB_OK);
        DestroyWindow(h);return 0;
    }
    case WM_DESTROY:
        KillTimer(h,StartupTimer);
        frame=nullptr;
        if(controller)controller->Close();
        release(picture);release(view);release(controller);release(environment);
        PostQuitMessage(ready?0:1);
        return 0;
    }
    return DefWindowProcW(h,msg,wp,lp);
}
} // namespace

int WINAPI WinMain(HINSTANCE app,HINSTANCE,LPSTR,int show){
    instance=app;
    SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32|LOAD_LIBRARY_SEARCH_USER_DIRS);
    if(FAILED(OleInitialize(nullptr)))return 1;
    SetCurrentProcessExplicitAppUserModelID(L"Reticle.OpticalStudio");
    brush=CreateSolidBrush(RGB(11,13,16));
    WNDCLASSEXW wc{sizeof(wc)};
    wc.lpfnWndProc=proc;
    wc.hInstance=app;
    wc.hIcon=LoadIconW(app,MAKEINTRESOURCEW(101));
    wc.hIconSm=(HICON)LoadImageW(app,MAKEINTRESOURCEW(101),IMAGE_ICON,16,16,LR_SHARED);
    wc.hCursor=LoadCursorW(nullptr,IDC_ARROW);
    wc.hbrBackground=brush;
    wc.lpszClassName=L"Reticle.OpticalStudio.Window";
    if(!RegisterClassExW(&wc))return 1;
    RECT work{};
    SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0);
    const int dpi=GetDpiForSystem();
    const int W=work.right-work.left,H=work.bottom-work.top;
    const int w=std::min(MulDiv(1440,dpi,96),W*95/100);
    const int h=std::min(MulDiv(932,dpi,96),H*94/100);
    frame=CreateWindowExW(0,wc.lpszClassName,title,WS_OVERLAPPEDWINDOW|WS_CLIPCHILDREN,
        work.left+(W-w)/2,work.top+(H-h)/2,w,h,nullptr,nullptr,app,nullptr);
    if(!frame)return 1;
    BOOL dark=TRUE;
    DwmSetWindowAttribute(frame,20,&dark,sizeof(dark));
    COLORREF colour=RGB(20,22,26);
    DwmSetWindowAttribute(frame,35,&colour,sizeof(colour));
    ShowWindow(frame,show);
    UpdateWindow(frame);
    SetTimer(frame,StartupTimer,90000,nullptr);
    auto dll=loader();
    auto start=dll?reinterpret_cast<decltype(&CreateCoreWebView2EnvironmentWithOptions)>(
        GetProcAddress(dll,"CreateCoreWebView2EnvironmentWithOptions")):nullptr;
    if(start){
        const auto profile=store+L"\\WebView2";
        HRESULT hr=on<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,
            IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [&](auto* h){return start(nullptr,profile.c_str(),nullptr,h);},gotEnvironment);
        if(FAILED(hr))fail(hr);
    }else fail(HRESULT_FROM_WIN32(ERROR_MOD_NOT_FOUND));
    MSG msg{};
    while(GetMessageW(&msg,nullptr,0,0)>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
    OleUninitialize();
    DeleteObject(brush);
    if(dll)FreeLibrary(dll);
    return static_cast<int>(msg.wParam);
}
