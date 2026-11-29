import { common, Want } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import { browserAutoPublisher } from '../BrowserAutoPublisher';

const SHARED_TEXT_LIMIT: number = 4096;
const VISIBLE_TEXT: string = 'document.body.innerText';

function isPracticePage(url: string, name: string): boolean {
  return (name === 'payment-reminder.html' || name === 'urgent-payment.html') &&
    url === 'resource://rawfile/' + name;
}

@Entry
@Component
struct Index {
  @State private loaded: boolean = false;
  @State private sharing: boolean = false;
  @State private page: string = 'payment-reminder.html';
  @State private status: string = '';
  private readonly browser: webview.WebviewController = new webview.WebviewController();

  onPageShow(): void {
    browserAutoPublisher.setVisible(true);
  }

  onPageHide(): void {
    browserAutoPublisher.setVisible(false);
  }

  aboutToDisappear(): void {
    browserAutoPublisher.setVisible(false);
    browserAutoPublisher.beginNavigation();
  }

  private open(page: string, resource: Resource): void {
    if (!this.loaded || this.sharing || this.page === page) return;
    this.loaded = false;
    this.status = '';
    browserAutoPublisher.beginNavigation();
    const previous = this.page;
    this.page = page;
    try {
      this.browser.loadUrl(resource);
    } catch {
      this.page = previous;
      this.loaded = isPracticePage(this.browser.getUrl(), previous);
      this.status = 'This practice page could not open.';
    }
  }

  private async visibleText(page: string): Promise<string> {
    if (!this.loaded || this.page !== page || !isPracticePage(this.browser.getUrl(), page)) return '';
    const result = await this.browser.runJavaScript(VISIBLE_TEXT);
    return result.startsWith('"') ? (JSON.parse(result) as string) : result;
  }

  private async share(): Promise<void> {
    if (!this.loaded || this.sharing) return;
    this.sharing = true;
    this.status = '';
    try {
      const text = await this.visibleText(this.page);
      if (text.trim().length < 12 || text.length > SHARED_TEXT_LIMIT) {
        this.status = 'The page has no supported passage to share.';
        return;
      }
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
      const want: Want = {
        bundleName: 'org.hackatum.calmguard.wifi',
        abilityName: 'EntryAbility',
        action: 'ohos.want.action.sendData',
        type: 'text/plain',
        parameters: { text: text },
      };
      await context.startAbility(want);
    } catch {
      this.status = 'CalmGuard could not open this practice page.';
    } finally {
      this.sharing = false;
    }
  }

  build() {
    Column({ space: 12 }) {
      Text('CalmGuard test browser')
        .fontSize(24).fontWeight(FontWeight.Bold).fontColor('#142D25')
      Row({ space: 8 }) {
        Button('Payment reminder')
          .layoutWeight(1).height(48).enabled(this.loaded && !this.sharing)
          .onClick(() => this.open('payment-reminder.html', $rawfile('payment-reminder.html')))
        Button('Urgent notice')
          .layoutWeight(1).height(48).enabled(this.loaded && !this.sharing)
          .onClick(() => this.open('urgent-payment.html', $rawfile('urgent-payment.html')))
      }.width('100%')
      Web({ src: $rawfile('payment-reminder.html'), controller: this.browser })
        .width('100%').layoutWeight(1)
        .javaScriptAccess(true).fileAccess(false).domStorageAccess(false)
        .blockNetwork(true).cacheMode(CacheMode.None)
        .onLoadIntercept((event: OnLoadInterceptEvent) => {
          return !isPracticePage(event.data.getRequestUrl(), this.page);
        })
        .onPageBegin(() => {
          this.loaded = false;
          browserAutoPublisher.beginNavigation();
        })
        .onPageEnd((event: OnPageEndEvent) => {
          if (!isPracticePage(event.url, this.page)) return;
          this.loaded = true;
          const page = this.page;
          browserAutoPublisher.loaded(() => this.visibleText(page));
        })
      Button('Check this page in CalmGuard')
        .width('100%').height(56).backgroundColor('#17674D')
        .enabled(this.loaded && !this.sharing)
        .onClick(() => { void this.share(); })
      if (this.status.length > 0) {
        Text(this.status).width('100%').fontSize(17).fontColor('#314D43')
      }
    }.width('100%').height('100%').padding(16)
      .alignItems(HorizontalAlign.Start).backgroundColor('#F5F8F6')
  }
}
