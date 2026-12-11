// Generic sample screens for trying dpeek without a project. Written for this app; no real product content.
import type { SourceFile } from '@dpeek/engine';

const NS = `xmlns="http://xamarin.com/schemas/2014/forms"
             xmlns:x="http://schemas.microsoft.com/winfx/2009/xaml"`;

const APP = `<?xml version="1.0" encoding="utf-8" ?>
<Application ${NS}
             x:Class="Sample.App">
    <Application.Resources>
        <ResourceDictionary>
            <Color x:Key="Primary">#1565C0</Color>
            <Color x:Key="Muted">#757575</Color>
            <Style TargetType="Label">
                <Setter Property="TextColor" Value="#212121" />
            </Style>
            <Style x:Key="Caption" TargetType="Label">
                <Setter Property="FontSize" Value="12" />
                <Setter Property="TextColor" Value="{StaticResource Muted}" />
            </Style>
            <Style x:Key="PrimaryButton" TargetType="Button">
                <Setter Property="BackgroundColor" Value="{StaticResource Primary}" />
                <Setter Property="TextColor" Value="White" />
            </Style>
        </ResourceDictionary>
    </Application.Resources>
</Application>
`;

const LOGIN = `<?xml version="1.0" encoding="utf-8" ?>
<ContentPage ${NS}
             x:Class="Sample.Views.LoginPage"
             Title="로그인"
             BackgroundColor="#F5F7FA">
    <Grid RowDefinitions="*,Auto,*" Padding="24,0">
        <Frame Grid.Row="1" CornerRadius="8" Padding="16">
            <StackLayout Spacing="12">
                <Label Text="창고 관리" FontSize="22" FontAttributes="Bold"
                       HorizontalTextAlignment="Center" />
                <Label Text="사번과 비밀번호를 입력하세요" Style="{StaticResource Caption}"
                       HorizontalTextAlignment="Center" />
                <Entry x:Name="UserId" Placeholder="사번" />
                <Entry x:Name="Password" Placeholder="비밀번호" IsPassword="True" />
                <StackLayout Orientation="Horizontal" Spacing="4">
                    <CheckBox IsChecked="True" />
                    <Label Text="사번 기억" VerticalOptions="Center" />
                </StackLayout>
                <Button Text="로그인" Style="{StaticResource PrimaryButton}" />
                <Label x:Name="ErrorText" TextColor="#D32F2F" FontSize="12" IsVisible="False" />
            </StackLayout>
        </Frame>
        <Label Grid.Row="2" Text="v1.0.0" Style="{StaticResource Caption}"
               HorizontalOptions="Center" VerticalOptions="End" Margin="0,0,0,12" />
    </Grid>
</ContentPage>
`;

const LIST = `<?xml version="1.0" encoding="utf-8" ?>
<ContentPage ${NS}
             xmlns:c="clr-namespace:Sample.Controls"
             x:Class="Sample.Views.StockOutPage"
             Title="출고 스캔">
    <Grid RowDefinitions="Auto,Auto,*,Auto" RowSpacing="0">
        <Grid Grid.Row="0" ColumnDefinitions="*,Auto" Padding="12,8" BackgroundColor="#E3F2FD">
            <Label Text="{Binding OrderNo}" FontAttributes="Bold" VerticalOptions="Center" />
            <Label Grid.Column="1" Text="{Binding Progress}" VerticalOptions="Center" />
        </Grid>
        <Grid Grid.Row="1" ColumnDefinitions="*,80" Padding="12,6" ColumnSpacing="8">
            <Entry x:Name="Barcode" Placeholder="바코드를 스캔하세요" />
            <Button Grid.Column="1" Text="조회" />
        </Grid>
        <CollectionView Grid.Row="2" ItemsSource="{Binding Items}" SelectionMode="Single">
            <CollectionView.ItemTemplate>
                <DataTemplate>
                    <Grid ColumnDefinitions="*,Auto" Padding="12,8" RowDefinitions="Auto,Auto" RowSpacing="2">
                        <VisualStateManager.VisualStateGroups>
                            <VisualStateGroup Name="CommonStates">
                                <VisualState Name="Normal" />
                                <VisualState Name="Selected">
                                    <VisualState.Setters>
                                        <Setter Property="BackgroundColor" Value="#FFF8E1" />
                                    </VisualState.Setters>
                                </VisualState>
                            </VisualStateGroup>
                        </VisualStateManager.VisualStateGroups>
                        <Label Text="{Binding ItemName}" FontAttributes="Bold" />
                        <Label Grid.Row="1" Text="{Binding Location}" Style="{StaticResource Caption}" />
                        <Label Grid.Column="1" Grid.RowSpan="2" Text="{Binding Qty}"
                               FontSize="18" VerticalOptions="Center" />
                    </Grid>
                </DataTemplate>
            </CollectionView.ItemTemplate>
        </CollectionView>
        <Grid Grid.Row="3" ColumnDefinitions="*,*" Padding="12,8" ColumnSpacing="8">
            <c:ActionButton Text="초기화" />
            <c:ActionButton Grid.Column="1" Text="출고 확정" />
        </Grid>
    </Grid>
</ContentPage>
`;

const ACTION = `<?xml version="1.0" encoding="utf-8" ?>
<ContentView ${NS}
             x:Class="Sample.Controls.ActionButton">
    <Button Style="{StaticResource PrimaryButton}" HeightRequest="52" FontSize="16" />
</ContentView>
`;

export function sampleFiles(): SourceFile[] {
  const t = Date.now();
  return [
    { path: 'Sample/App.xaml', text: APP, mtime: t },
    { path: 'Sample/Views/LoginPage.xaml', text: LOGIN, mtime: t },
    { path: 'Sample/Views/StockOutPage.xaml', text: LIST, mtime: t },
    { path: 'Sample/Controls/ActionButton.xaml', text: ACTION, mtime: t },
  ];
}
export const SAMPLE_FIRST = 'Sample/Views/StockOutPage.xaml';
